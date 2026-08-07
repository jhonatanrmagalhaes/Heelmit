// Shared request/response contract between the frontend and the two stateless
// API routes (app/api/convert, app/api/download). Nothing here depends on
// Next.js, React, or the engine's internal types — this is the wire format.

export interface DockerfileInput {
  /** relative path as provided by the user, e.g. "web/Dockerfile" */
  path: string;
  content: string;
}

export interface ChartOptionsInput {
  chartName: string;
  chartVersion: string;
  appVersion: string;
  description?: string;
}

export interface ConvertRequest {
  composeYaml: string;
  dockerfiles: DockerfileInput[];
  options: ChartOptionsInput;
  /** raw text of a user-edited values.yaml; when present, used verbatim instead of the generated one */
  valuesYamlOverride: string | null;
}

export interface DownloadRequest extends ConvertRequest {
  format: "tgz" | "zip";
}

export interface PublishRequest extends ConvertRequest {
  /** Classic GitHub PAT, scoped `write:packages`. Used once per request to
   * push to the caller's own GHCR namespace — never persisted server-side. */
  githubToken: string;
}

export interface PublishResponse {
  ociReference: string;
  version: string;
  installCommand: string;
}

export type ChartFileMap = Record<string, string>;

export interface RenderedManifest {
  id: string;
  apiVersion: string;
  kind: string;
  name: string;
  namespace: string | null;
  sourceTemplate: string;
  yaml: string;
}

export type LintSeverity = "ERROR" | "WARNING";

export interface LintIssue {
  severity: LintSeverity;
  message: string;
}

export interface ConversionWarning {
  code: string;
  message: string;
  serviceName?: string;
}

export interface ConvertResponse {
  chart: { files: ChartFileMap };
  rendered: { manifests: RenderedManifest[] };
  lint: { ok: boolean; issues: LintIssue[] };
  warnings: ConversionWarning[];
  ir: { chartName: string; services: string[] };
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

export const API_ERROR_CODES = [
  "COMPOSE_PARSE_ERROR",
  "DOCKERFILE_PARSE_ERROR",
  "VALIDATION_ERROR",
  "PAYLOAD_TOO_LARGE",
  "TOO_MANY_SERVICES",
  "HELM_NOT_AVAILABLE",
  "HELM_EXEC_ERROR",
  "GITHUB_AUTH_ERROR",
  "RATE_LIMITED",
  "INTERNAL_ERROR",
] as const;

export type ApiErrorCode = (typeof API_ERROR_CODES)[number];
