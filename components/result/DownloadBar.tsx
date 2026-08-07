"use client";

import { useState } from "react";
import JSZip from "jszip";
import { Download, Info, Package } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useConverterStore } from "@/lib/store/converter-store";
import type { ApiErrorBody } from "@/lib/api-types";

async function downloadTgz(
  composeYaml: string,
  dockerfiles: { path: string; content: string }[],
  options: { chartName: string; chartVersion: string; appVersion: string; description?: string },
  valuesYamlOverride: string | null
) {
  const res = await fetch("/api/download", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ composeYaml, dockerfiles, options, valuesYamlOverride, format: "tgz" }),
  });

  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as ApiErrorBody | null;
    throw new Error(body?.error?.message ?? `Packaging failed (${res.status})`);
  }

  const disposition = res.headers.get("Content-Disposition") ?? "";
  const filenameMatch = disposition.match(/filename="([^"]+)"/);
  const filename = filenameMatch?.[1] ?? "chart.tgz";

  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

async function downloadSourceZip(files: Record<string, string>, chartName: string) {
  const zip = new JSZip();
  const root = zip.folder(chartName) ?? zip;
  for (const [path, content] of Object.entries(files)) {
    root.file(path, content);
  }
  const blob = await zip.generateAsync({ type: "blob" });

  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${chartName}-source.zip`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function DownloadBar() {
  const result = useConverterStore((s) => s.result);
  const composeYaml = useConverterStore((s) => s.composeYaml);
  const dockerfiles = useConverterStore((s) => s.dockerfiles);
  const options = useConverterStore((s) => s.options);
  const valuesYamlOverride = useConverterStore((s) => s.valuesYamlOverride);
  const [note, setNote] = useState<string | null>(null);
  const [isZipping, setIsZipping] = useState(false);
  const [isPackaging, setIsPackaging] = useState(false);

  if (!result) return null;

  const chartName = result.ir.chartName || "chart";
  const currentValues = valuesYamlOverride ?? result.chart.files["values.yaml"] ?? null;

  const handleZipDownload = async () => {
    setNote(null);
    setIsZipping(true);
    try {
      await downloadSourceZip(result.chart.files, chartName);
    } finally {
      setIsZipping(false);
    }
  };

  const handleTgzDownload = async () => {
    setNote(null);
    setIsPackaging(true);
    try {
      await downloadTgz(composeYaml, dockerfiles, options, currentValues);
    } catch (err) {
      setNote(err instanceof Error ? err.message : "Chart packaging failed.");
    } finally {
      setIsPackaging(false);
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={handleZipDownload} disabled={isZipping}>
          <Download className="size-4" />
          Download source (.zip)
        </Button>
        <Button variant="secondary" onClick={handleTgzDownload} disabled={isPackaging}>
          <Package className="size-4" />
          Download chart (.tgz)
        </Button>
      </div>
      {note && (
        <div className="flex items-start gap-2 rounded-md border border-danger/30 bg-danger-subtle px-3 py-2 text-xs text-danger">
          <Info className="mt-0.5 size-3.5 shrink-0" />
          <span>{note}</span>
        </div>
      )}
    </div>
  );
}
