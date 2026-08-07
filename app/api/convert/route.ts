import { NextResponse } from "next/server";
import { convertRequestSchema } from "@/lib/validation/request-schemas";
import { isRateLimited, clientKeyFromRequest } from "@/lib/validation/rate-limit";
import { runConversionPipeline, PipelineError } from "@/lib/pipeline";
import type { ApiErrorBody } from "@/lib/api-types";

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

  const parsed = convertRequestSchema.safeParse(body);
  if (!parsed.success) {
    return errorResponse(400, "VALIDATION_ERROR", parsed.error.issues.map((i) => i.message).join("; "));
  }

  try {
    const result = await runConversionPipeline(parsed.data);
    // Log only shape/size metadata — request bodies may contain
    // accidentally-pasted secrets and must never be logged in full.
    console.info("[convert]", {
      services: result.ir.services.length,
      warnings: result.warnings.length,
      lintOk: result.lint.ok,
    });
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof PipelineError) {
      const status = err.code === "COMPOSE_PARSE_ERROR" ? 400 : 500;
      return errorResponse(status, err.code, err.message);
    }
    console.error("[convert] unexpected error", err instanceof Error ? err.message : err);
    return errorResponse(500, "INTERNAL_ERROR", "Unexpected server error during conversion.");
  }
}
