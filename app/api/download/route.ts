import { NextResponse } from "next/server";
import JSZip from "jszip";
import { downloadRequestSchema } from "@/lib/validation/request-schemas";
import { isRateLimited, clientKeyFromRequest } from "@/lib/validation/rate-limit";
import { runConversionPipeline, packageChartAsTgz, PipelineError } from "@/lib/pipeline";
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

  const parsed = downloadRequestSchema.safeParse(body);
  if (!parsed.success) {
    return errorResponse(400, "VALIDATION_ERROR", parsed.error.issues.map((i) => i.message).join("; "));
  }

  const { format, ...pipelineInput } = parsed.data;

  try {
    if (format === "tgz") {
      const { buffer, filename } = await packageChartAsTgz(pipelineInput);
      console.info("[download]", { format, filename, bytes: buffer.length });
      return new NextResponse(new Uint8Array(buffer), {
        status: 200,
        headers: {
          "Content-Type": "application/gzip",
          "Content-Disposition": `attachment; filename="${filename}"`,
          "Content-Length": String(buffer.length),
        },
      });
    }

    // zip: re-run the full pipeline (not just the engine) so the source
    // archive reflects the same lint-validated file set /api/convert showed.
    const result = await runConversionPipeline(pipelineInput);
    const chartName = result.ir.chartName || "chart";
    const zip = new JSZip();
    const root = zip.folder(chartName) ?? zip;
    for (const [path, content] of Object.entries(result.chart.files)) {
      root.file(path, content);
    }
    const zipBuffer = await zip.generateAsync({ type: "nodebuffer" });
    console.info("[download]", { format, chartName, bytes: zipBuffer.length });
    return new NextResponse(new Uint8Array(zipBuffer), {
      status: 200,
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="${chartName}-source.zip"`,
        "Content-Length": String(zipBuffer.length),
      },
    });
  } catch (err) {
    if (err instanceof PipelineError) {
      const status = err.code === "COMPOSE_PARSE_ERROR" ? 400 : 500;
      return errorResponse(status, err.code, err.message);
    }
    console.error("[download] unexpected error", err instanceof Error ? err.message : err);
    return errorResponse(500, "INTERNAL_ERROR", "Unexpected server error while packaging the chart.");
  }
}
