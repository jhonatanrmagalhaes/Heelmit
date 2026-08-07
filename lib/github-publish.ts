import { promises as fs } from "node:fs";
import path from "node:path";
import { convertComposeToChart, type ChartFileMap } from "@/lib/engine";
import { withTempChartDir } from "@/lib/helm/workspace";
import { runHelmPackage, runHelmRegistryLogin, runHelmPush, runHelmRegistryLogout, HelmExecError } from "@/lib/helm/exec";
import { PipelineError, type PipelineInput } from "@/lib/pipeline";

const GHCR_REGISTRY = "ghcr.io";
const GITHUB_API_TIMEOUT_MS = 10_000;

/** Distinct from PipelineError so the UI can tell "reconnect/check your
 * token" apart from a generic packaging failure. */
export class GithubAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GithubAuthError";
  }
}

export interface PublishInput extends PipelineInput {
  githubToken: string;
}

export interface PublishResult {
  ociReference: string;
  version: string;
  installCommand: string;
}

/** Derives the username from the token itself — never trust a
 * client-supplied username, the token is the actual proof of identity.
 * Exported for unit testing (mocks `fetch`) — no real network calls in tests. */
export async function fetchGithubUsername(token: string): Promise<string> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), GITHUB_API_TIMEOUT_MS);

  let res: Response;
  try {
    res = await fetch("https://api.github.com/user", {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
      },
      signal: controller.signal,
    });
  } catch {
    throw new GithubAuthError("Could not reach GitHub to verify the token.");
  } finally {
    clearTimeout(timeoutId);
  }

  if (res.status === 401) {
    throw new GithubAuthError("GitHub rejected this token — it may be invalid or expired.");
  }
  if (!res.ok) {
    throw new GithubAuthError(`GitHub API returned ${res.status} while verifying the token.`);
  }

  const body = (await res.json()) as { login?: string };
  if (!body.login) {
    throw new GithubAuthError("GitHub did not return a username for this token.");
  }
  // GitHub usernames can be mixed-case; OCI repository paths can't.
  return body.login.toLowerCase();
}

/**
 * Packages the chart and pushes it to the caller's own GHCR namespace as
 * an OCI artifact. Same stateless pattern as `packageChartAsTgz` in
 * lib/pipeline.ts: re-derive the chart from scratch, do everything inside
 * a per-request temp directory, clean up in `finally`. The token is never
 * written to disk outside a temp registry-config file scoped to this one
 * request, never logged, and never passed as a CLI argument (piped via
 * stdin into `helm registry login` instead).
 */
export async function publishChartToGhcr(input: PublishInput): Promise<PublishResult> {
  const username = await fetchGithubUsername(input.githubToken);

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

  // The request schema already rejects chart names that aren't OCI-safe
  // before this function ever runs.
  const chartName = input.options.chartName;

  return withTempChartDir(finalFiles, async (chartDir) => {
    const workRoot = path.dirname(chartDir);
    const destDir = path.join(workRoot, "dist");
    const registryConfigPath = path.join(workRoot, "registry-config.json");
    await fs.mkdir(destDir, { recursive: true });

    let tgzPath: string;
    let version: string;
    try {
      await runHelmPackage(chartDir, destDir);
      const entries = await fs.readdir(destDir);
      const tgzName = entries.find((f) => f.endsWith(".tgz"));
      if (!tgzName) {
        throw new PipelineError("HELM_EXEC_ERROR", "helm package did not produce a .tgz file");
      }
      tgzPath = path.join(destDir, tgzName);
      const versionMatch = tgzName.match(/-([^-]+)\.tgz$/);
      version = versionMatch ? versionMatch[1] : input.options.chartVersion;
    } catch (err) {
      if (err instanceof PipelineError) throw err;
      if (err instanceof HelmExecError) {
        throw new PipelineError("HELM_EXEC_ERROR", `helm package failed: ${err.message}`);
      }
      throw err;
    }

    const ociRepo = `oci://${GHCR_REGISTRY}/${username}`;

    // Login succeeding doesn't guarantee the push will: a token missing
    // write:packages scope commonly passes login (basic identity check)
    // but is then denied at push time. Treat failures from either step as
    // an auth/scope problem, not a generic exec failure, so the UI can
    // point the user back at their token instead of a vague error.
    try {
      await runHelmRegistryLogin(GHCR_REGISTRY, username, input.githubToken, registryConfigPath);
      try {
        await runHelmPush(tgzPath, ociRepo, registryConfigPath);
      } finally {
        // Best-effort — the whole temp dir (including this config file)
        // is deleted right after regardless of outcome.
        await runHelmRegistryLogout(GHCR_REGISTRY, registryConfigPath).catch(() => {});
      }
    } catch (err) {
      if (err instanceof HelmExecError) {
        throw new GithubAuthError(
          "GitHub rejected the push. Confirm the token has the write:packages scope and hasn't expired."
        );
      }
      throw err;
    }

    return {
      ociReference: `${ociRepo}/${chartName}`,
      version,
      installCommand: `helm install ${chartName} ${ociRepo}/${chartName} --version ${version}`,
    };
  });
}
