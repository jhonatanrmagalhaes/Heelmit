import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { convertComposeToChart, sanitizeK8sName, type ChartFileMap } from "@/lib/engine";
import { withTempChartDir } from "@/lib/helm/workspace";
import { runHelmLint, runHelmTemplate, runHelmPackage, HelmExecError } from "@/lib/helm/exec";
import { parseLintOutput } from "@/lib/helm/parse-lint-output";
import { splitRenderedManifests } from "@/lib/helm/split-rendered";
import type { ConversionWarning, LintIssue, RenderedManifest } from "@/lib/api-types";

export class PipelineError extends Error {
  constructor(
    public readonly code: "COMPOSE_PARSE_ERROR" | "HELM_EXEC_ERROR",
    message: string
  ) {
    super(message);
    this.name = "PipelineError";
  }
}

export interface PipelineInput {
  composeYaml: string;
  dockerfiles: { path: string; content: string }[];
  options: { chartName: string; chartVersion: string; appVersion: string; description?: string };
  valuesYamlOverride: string | null;
}

export interface PipelineResult {
  chart: { files: ChartFileMap };
  rendered: { manifests: RenderedManifest[] };
  lint: { ok: boolean; issues: LintIssue[] };
  warnings: ConversionWarning[];
  ir: { chartName: string; services: string[] };
}

/**
 * The full, stateless convert pipeline shared by /api/convert and
 * /api/download: engine (parse + generate) -> temp chart dir -> real
 * `helm lint` + `helm template` -> rendered-manifest split. Re-run from
 * scratch on every call; nothing here persists between requests.
 */
export async function runConversionPipeline(input: PipelineInput): Promise<PipelineResult> {
  let chart: ChartFileMap;
  let ir: { chartName: string; services: unknown[] };
  let warnings: ConversionWarning[];

  try {
    const result = convertComposeToChart({
      composeYaml: input.composeYaml,
      dockerfiles: input.dockerfiles,
      options: input.options,
    });
    chart = result.chart;
    ir = result.ir;
    warnings = result.warnings;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new PipelineError("COMPOSE_PARSE_ERROR", msg);
  }

  const finalFiles: ChartFileMap = { ...chart };
  if (input.valuesYamlOverride !== null) {
    finalFiles["values.yaml"] = input.valuesYamlOverride;
  }

  const releaseName = sanitizeK8sName(input.options.chartName || "release");

  try {
    const { lint, rendered } = await withTempChartDir(finalFiles, async (chartDir) => {
      const lintResult = await runHelmLint(chartDir);
      const templateResult = await runHelmTemplate(chartDir, releaseName);
      return {
        lint: parseLintOutput(lintResult.stdout, lintResult.failed),
        rendered: splitRenderedManifests(templateResult.stdout),
      };
    });

    return {
      chart: { files: finalFiles },
      rendered: { manifests: rendered },
      lint,
      warnings,
      ir: { chartName: ir.chartName, services: (ir.services as { name: string }[]).map((s) => s.name) },
    };
  } catch (err) {
    if (err instanceof HelmExecError) {
      throw new PipelineError("HELM_EXEC_ERROR", `helm template failed: ${err.message}\n${err.stderr}`);
    }
    throw err;
  }
}

export interface PackagedTgz {
  buffer: Buffer;
  filename: string;
}

/**
 * Generates the chart and packages it via the real `helm package` CLI
 * (byte-correct .tgz, since helm is already a hard dependency) — used only
 * by the "tgz" branch of /api/download. Re-derives the chart from scratch,
 * consistent with the rest of this tool's fully stateless design.
 */
export async function packageChartAsTgz(input: PipelineInput): Promise<PackagedTgz> {
  let chart: ChartFileMap;

  try {
    const result = convertComposeToChart({
      composeYaml: input.composeYaml,
      dockerfiles: input.dockerfiles,
      options: input.options,
    });
    chart = result.chart;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new PipelineError("COMPOSE_PARSE_ERROR", msg);
  }

  const finalFiles: ChartFileMap = { ...chart };
  if (input.valuesYamlOverride !== null) {
    finalFiles["values.yaml"] = input.valuesYamlOverride;
  }

  try {
    return await withTempChartDir(finalFiles, async (chartDir) => {
      const destDir = await fs.mkdtemp(path.join(os.tmpdir(), "d2h-pkg-"));
      try {
        await runHelmPackage(chartDir, destDir);
        const entries = await fs.readdir(destDir);
        const tgzName = entries.find((f) => f.endsWith(".tgz"));
        if (!tgzName) {
          throw new PipelineError("HELM_EXEC_ERROR", "helm package did not produce a .tgz file");
        }
        const buffer = await fs.readFile(path.join(destDir, tgzName));
        return { buffer, filename: tgzName };
      } finally {
        await fs.rm(destDir, { recursive: true, force: true });
      }
    });
  } catch (err) {
    if (err instanceof PipelineError) throw err;
    if (err instanceof HelmExecError) {
      throw new PipelineError("HELM_EXEC_ERROR", `helm package failed: ${err.message}\n${err.stderr}`);
    }
    throw err;
  }
}
