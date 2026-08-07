import { NextResponse } from "next/server";
import { publishRequestSchema } from "@/lib/validation/request-schemas";
import { isRateLimited, clientKeyFromRequest } from "@/lib/validation/rate-limit";
import { publishChartToGhcr, GithubAuthError } from "@/lib/github-publish";
import { PipelineError } from "@/lib/pipeline";
import type { ApiErrorBody, PublishResponse } from "@/lib/api-types";

export const runtime = "nodejs";

function errorResponse(status: number, code: ApiErrorBody["error"]["code"], message: string) {
  return NextResponse.json<ApiErrorBody>({ error: { code, message } }, { status });
}

export async function POST(req: Request) {
  if (req.headers.get("content-type")?.includes("application/json") !== true) {
    return errorResponse(415, "VALIDATION_ERROR", "Content-Type must be application/json");
  }

  if (isRateLimited(clientKeyFromRequest(req))) {
    return errorResponse(429, "RATE_LIMITED", "Too many requests — please slow down.");
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return errorResponse(400, "VALIDATION_ERROR", "Request body must be valid JSON");
  }

  const parsed = publishRequestSchema.safeParse(body);
  if (!parsed.success) {
    return errorResponse(400, "VALIDATION_ERROR", parsed.error.issues.map((i) => i.message).join("; "));
  }

  const { githubToken, ...pipelineInput } = parsed.data;

  try {
    const result = await publishChartToGhcr({ ...pipelineInput, githubToken });
    // Never log the token or chart contents — only enough to debug a
    // failed deploy report, matching the other routes' logging posture.
    console.info("[github/publish]", { chartName: pipelineInput.options.chartName, version: result.version });
    return NextResponse.json<PublishResponse>(result);
  } catch (err) {
    if (err instanceof GithubAuthError) {
      return errorResponse(401, "GITHUB_AUTH_ERROR", err.message);
    }
    if (err instanceof PipelineError) {
      const status = err.code === "COMPOSE_PARSE_ERROR" ? 400 : 500;
      return errorResponse(status, err.code, err.message);
    }
    console.error("[github/publish] unexpected error", err instanceof Error ? err.message : err);
    return errorResponse(500, "INTERNAL_ERROR", "Unexpected server error while publishing the chart.");
  }
}
