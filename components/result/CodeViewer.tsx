"use client";

import { FileCode2 } from "lucide-react";
import { MonacoYaml } from "@/components/ui/MonacoYaml";
import { Badge } from "@/components/ui/Badge";
import { useConverterStore } from "@/lib/store/converter-store";

export function CodeViewer() {
  const result = useConverterStore((s) => s.result);
  const selectedFile = useConverterStore((s) => s.selectedFile);

  if (!result || !selectedFile) {
    return (
      <div className="flex h-full items-center justify-center text-sm text-text-tertiary">
        Select a file to preview it
      </div>
    );
  }

  const isSource = selectedFile.tab === "source";
  const content = isSource
    ? (result.chart.files[selectedFile.key] ?? "")
    : (result.rendered.manifests.find((m) => m.id === selectedFile.key)?.yaml ?? "");

  const manifest = isSource
    ? null
    : result.rendered.manifests.find((m) => m.id === selectedFile.key);

  const displayPath = isSource
    ? selectedFile.key
    : `${manifest?.kind}/${manifest?.name}.yaml`;

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <div className="flex h-10 shrink-0 items-center gap-2 border-b border-border px-4">
        <FileCode2 className="size-3.5 shrink-0 text-text-tertiary" />
        <span className="truncate font-mono text-xs text-text-secondary">{displayPath}</span>
        {manifest && (
          <Badge variant="accent" className="ml-auto shrink-0">
            rendered from {manifest.sourceTemplate}
          </Badge>
        )}
      </div>
      <div className="min-h-0 flex-1">
        <MonacoYaml path={`source-view/${displayPath}`} label={displayPath} value={content} readOnly />
      </div>
    </div>
  );
}
