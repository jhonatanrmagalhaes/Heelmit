import { NextResponse } from "next/server";
import { isHelmAvailable } from "@/lib/helm/exec";

export const runtime = "nodejs";

export async function GET() {
  const helmAvailable = await isHelmAvailable();
  return NextResponse.json(
    { ok: helmAvailable, helmAvailable },
    { status: helmAvailable ? 200 : 503 }
  );
}
