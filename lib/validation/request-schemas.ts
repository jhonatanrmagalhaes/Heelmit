import { z } from "zod";
import {
  MAX_COMPOSE_BYTES,
  MAX_DOCKERFILE_BYTES,
  MAX_DOCKERFILES,
  MAX_TOTAL_UPLOAD_BYTES,
  byteLength,
} from "./limits";

const safeRelativePath = z
  .string()
  .min(1)
  .max(255)
  .refine((p) => !p.includes("..") && !p.startsWith("/") && !/^[a-zA-Z]:/.test(p), {
    message: "path must be a relative path with no parent traversal",
  });

const dockerfileInputSchema = z.object({
  path: safeRelativePath,
  content: z.string().max(MAX_DOCKERFILE_BYTES),
});

const chartOptionsSchema = z.object({
  chartName: z.string().min(1).max(63),
  chartVersion: z.string().min(1).max(32),
  appVersion: z.string().min(1).max(32),
  description: z.string().max(500).optional(),
});

const baseConvertSchema = z.object({
  // Empty is valid when at least one Dockerfile is provided instead — see
  // requireComposeOrDockerfiles below.
  composeYaml: z.string().max(MAX_COMPOSE_BYTES),
  dockerfiles: z.array(dockerfileInputSchema).max(MAX_DOCKERFILES),
  options: chartOptionsSchema,
  valuesYamlOverride: z.string().max(MAX_COMPOSE_BYTES).nullable(),
});

function checkTotalSize(data: { composeYaml: string; dockerfiles: { content: string }[] }, ctx: z.RefinementCtx) {
  const total =
    byteLength(data.composeYaml) + data.dockerfiles.reduce((sum, f) => sum + byteLength(f.content), 0);
  if (total > MAX_TOTAL_UPLOAD_BYTES) {
    ctx.addIssue({
      code: "custom",
      message: `total upload size ${total} bytes exceeds the ${MAX_TOTAL_UPLOAD_BYTES} byte limit`,
      path: ["dockerfiles"],
    });
  }
}

function requireComposeOrDockerfiles(
  data: { composeYaml: string; dockerfiles: unknown[] },
  ctx: z.RefinementCtx
) {
  if (data.composeYaml.trim().length === 0 && data.dockerfiles.length === 0) {
    ctx.addIssue({
      code: "custom",
      message: "Provide a docker-compose.yml or at least one Dockerfile.",
      path: ["composeYaml"],
    });
  }
}

// OCI distribution spec repository-name component: lowercase alphanumeric,
// separated by single dots/underscores/hyphens (or double underscores).
const OCI_NAME_RE = /^[a-z0-9]+((\.|_|__|-+)[a-z0-9]+)*$/;

/** Only relevant for the publish schema — `helm push` derives the OCI
 * repository path from Chart.yaml's `name`, and OCI paths reject anything
 * outside this charset. Reject upfront with a clear message rather than
 * silently transforming the name, which would make the pushed reference
 * diverge from what's shown elsewhere in the UI. */
function requireOciSafeChartName(data: { options: { chartName: string } }, ctx: z.RefinementCtx) {
  if (!OCI_NAME_RE.test(data.options.chartName)) {
    ctx.addIssue({
      code: "custom",
      message:
        "Chart name must be lowercase letters, numbers, dots, underscores, or hyphens to publish to GHCR — rename it in Chart options and reconvert.",
      path: ["options", "chartName"],
    });
  }
}

export const convertRequestSchema = baseConvertSchema
  .superRefine(checkTotalSize)
  .superRefine(requireComposeOrDockerfiles);

export const downloadRequestSchema = baseConvertSchema
  .extend({ format: z.enum(["tgz", "zip"]) })
  .superRefine(checkTotalSize)
  .superRefine(requireComposeOrDockerfiles);

export const publishRequestSchema = baseConvertSchema
  .extend({ githubToken: z.string().min(1).max(255) })
  .superRefine(checkTotalSize)
  .superRefine(requireComposeOrDockerfiles)
  .superRefine(requireOciSafeChartName);

export type ConvertRequestParsed = z.infer<typeof convertRequestSchema>;
export type DownloadRequestParsed = z.infer<typeof downloadRequestSchema>;
export type PublishRequestParsed = z.infer<typeof publishRequestSchema>;
