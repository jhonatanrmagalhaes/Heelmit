import { parseCompose } from "./compose-parser";
import { parseDockerfile } from "./dockerfile-parser";
import { buildIntermediateModel } from "./model-builder";
import { generateChart } from "./chart-generator";
import { synthesizeComposeFromDockerfiles, looksLikeDockerfile } from "./dockerfile-only";
import type { ChartFileMap, ChartIR, ChartOptions, ConversionWarning } from "./types";

export * from "./types";
export { parseCompose } from "./compose-parser";
export { parseDockerfile } from "./dockerfile-parser";
export { buildIntermediateModel, MAX_SERVICES } from "./model-builder";
export { generateChart } from "./chart-generator";
export { sanitizeK8sName, sanitizeUniqueNames } from "./naming";
export { synthesizeComposeFromDockerfiles, looksLikeDockerfile } from "./dockerfile-only";

const DEFAULT_OPTIONS: ChartOptions = {
  chartName: "my-app",
  chartVersion: "0.1.0",
  appVersion: "1.0.0",
};

export interface ConvertComposeToChartInput {
  composeYaml: string;
  dockerfiles: { path: string; content: string }[];
  options?: Partial<ChartOptions>;
}

export interface ConvertComposeToChartResult {
  chart: ChartFileMap;
  ir: ChartIR;
  warnings: ConversionWarning[];
}

/**
 * End-to-end entry point: docker-compose YAML and/or one or more
 * Dockerfiles in, a fully assembled Helm chart file map out. Pure
 * function — no I/O, no React/Next.js dependency.
 *
 * `composeYaml` is optional: with no compose file, each Dockerfile
 * becomes its own service (see `synthesizeComposeFromDockerfiles`) — this
 * is what lets a bare single-Dockerfile project convert without requiring
 * a docker-compose.yml at all. There's only one paste surface in the UI,
 * so if `composeYaml` itself looks like a Dockerfile rather than compose
 * YAML (see `looksLikeDockerfile`), it's treated as one instead of failing
 * to parse as compose.
 */
export function convertComposeToChart(input: ConvertComposeToChartInput): ConvertComposeToChartResult {
  const options: ChartOptions = { ...DEFAULT_OPTIONS, ...input.options };

  const pastedText = input.composeYaml.trim();
  let dockerfiles = input.dockerfiles;
  let compose: ReturnType<typeof parseCompose>["compose"];
  let parseWarnings: ConversionWarning[] = [];

  if (pastedText.length > 0 && looksLikeDockerfile(pastedText)) {
    const path = uniquePastedDockerfilePath(dockerfiles);
    dockerfiles = [...dockerfiles, { path, content: input.composeYaml }];
    parseWarnings = [
      {
        code: "PASTED_CONTENT_TREATED_AS_DOCKERFILE",
        message:
          "The pasted content looked like a Dockerfile rather than a docker-compose.yml, so it was converted as one.",
      },
    ];
    compose = synthesizeComposeFromDockerfiles(dockerfiles);
  } else if (pastedText.length > 0) {
    const result = parseCompose(input.composeYaml);
    compose = result.compose;
    parseWarnings = result.warnings;
  } else if (dockerfiles.length > 0) {
    compose = synthesizeComposeFromDockerfiles(dockerfiles);
  } else {
    throw new Error("Provide a docker-compose.yml or at least one Dockerfile to convert.");
  }

  const dockerfileMap = new Map<string, ReturnType<typeof parseDockerfile>>();
  for (const df of dockerfiles) {
    dockerfileMap.set(df.path, parseDockerfile(df.content));
  }

  const ir = buildIntermediateModel(compose, dockerfileMap);
  ir.chartName = options.chartName;
  ir.warnings.unshift(...parseWarnings);

  const chart = generateChart(ir, options);

  return { chart, ir, warnings: ir.warnings };
}

/** Picks "Dockerfile", falling back to "Dockerfile.pasted" (then .2, .3, ...)
 * if a same-named file was already uploaded alongside the paste. */
function uniquePastedDockerfilePath(existing: { path: string }[]): string {
  const used = new Set(existing.map((d) => d.path));
  if (!used.has("Dockerfile")) return "Dockerfile";
  if (!used.has("Dockerfile.pasted")) return "Dockerfile.pasted";
  let n = 2;
  while (used.has(`Dockerfile.pasted-${n}`)) n++;
  return `Dockerfile.pasted-${n}`;
}
