// Single seam between the UI and the conversion backend.
import type { ApiErrorBody, ConvertRequest, ConvertResponse } from "@/lib/api-types";

export async function convert(request: ConvertRequest): Promise<ConvertResponse> {
  const res = await fetch("/api/convert", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(request),
  });

  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as ApiErrorBody | null;
    throw new Error(body?.error?.message ?? `Conversion failed (${res.status})`);
  }

  return (await res.json()) as ConvertResponse;
}
