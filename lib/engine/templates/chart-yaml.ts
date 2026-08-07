import type { ChartOptions } from "../types";

const SEMVER_RE = /^\d+\.\d+\.\d+(-[0-9A-Za-z-.]+)?(\+[0-9A-Za-z-.]+)?$/;

/**
 * Build the plain object that gets serialized (via YAML.stringify) into
 * Chart.yaml. `version` must be valid SemVer2 — invalid input falls back
 * to "0.1.0" rather than producing a chart Helm will refuse to lint.
 */
export function buildChartYamlObject(options: ChartOptions): Record<string, unknown> {
  const version = SEMVER_RE.test(options.chartVersion) ? options.chartVersion : "0.1.0";

  return {
    apiVersion: "v2",
    name: options.chartName,
    description: options.description ?? "A Helm chart generated from a docker-compose project by Heelmit.",
    type: "application",
    version,
    appVersion: options.appVersion,
  };
}
