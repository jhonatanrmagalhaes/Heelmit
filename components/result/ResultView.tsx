"use client";

import { ArrowLeft } from "lucide-react";
import { FileTree } from "@/components/result/FileTree";
import { CodeViewer } from "@/components/result/CodeViewer";
import { LintPanel } from "@/components/result/LintPanel";
import { DeployCommands } from "@/components/result/DeployCommands";
import { GithubPublish } from "@/components/result/GithubPublish";
import { DownloadBar } from "@/components/result/DownloadBar";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { useConverterStore } from "@/lib/store/converter-store";

export function ResultView() {
  const result = useConverterStore((s) => s.result);
  const backToInputFromResult = useConverterStore((s) => s.backToInputFromResult);

  if (!result) return null;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center justify-between border-b border-border px-6 py-4">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="sm" onClick={backToInputFromResult}>
            <ArrowLeft className="size-3.5" />
            Edit input
          </Button>
          <div className="h-4 w-px bg-border" />
          <h2 className="font-mono text-sm text-text-primary">{result.ir.chartName}</h2>
          <Badge variant="neutral">{result.ir.services.length} services</Badge>
        </div>
        <DownloadBar />
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[240px_1fr_380px]">
        <div className="min-h-0 overflow-y-auto border-b border-border lg:border-b-0 lg:border-r">
          <FileTree />
        </div>

        <div className="min-h-0 border-b border-border lg:border-b-0 lg:border-r">
          <CodeViewer />
        </div>

        <div className="min-h-0 overflow-y-auto p-4">
          <div className="flex flex-col gap-4">
            <LintPanel />
            <DeployCommands />
            <GithubPublish />
          </div>
        </div>
      </div>
    </div>
  );
}
