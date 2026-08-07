"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { parse as parseYaml } from "yaml";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { useConverterStore } from "@/lib/store/converter-store";

function CommandLine({ command }: { command: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(command);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard access can be denied by browser permissions/context;
      // failing silently is preferable to an unhandled rejection here.
    }
  };

  return (
    <div className="flex items-center justify-between gap-2 rounded-md border border-border bg-bg-elevated px-3 py-2">
      <code className="scrollbar-hidden min-w-0 flex-1 overflow-x-auto whitespace-pre font-mono text-xs text-text-primary">
        {command}
      </code>
      <button
        type="button"
        onClick={handleCopy}
        className="shrink-0 rounded-sm p-1 text-text-tertiary transition-colors duration-150 ease-out hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        aria-label="Copy command"
      >
        {copied ? <Check className="size-3.5 text-success" /> : <Copy className="size-3.5" />}
      </button>
    </div>
  );
}

export function DeployCommands() {
  const result = useConverterStore((s) => s.result);
  if (!result) return null;

  const chartName = result.ir.chartName || "chart";

  let version = "0.1.0";
  try {
    const parsed = parseYaml(result.chart.files["Chart.yaml"] ?? "") as { version?: string } | null;
    if (parsed?.version) version = parsed.version;
  } catch {
    // keep the default above — this is a display hint, not a source of truth
  }

  const tgzFile = `${chartName}-${version}.tgz`;

  const commands = [
    { label: "Install", command: `helm install ${chartName} ./${tgzFile}` },
    { label: "Upgrade an existing release", command: `helm upgrade --install ${chartName} ./${tgzFile}` },
    { label: "Preview the rendered manifests first", command: `helm template ${chartName} ./${tgzFile}` },
  ];

  return (
    <Card>
      <CardHeader>
        <CardTitle>Deploy this chart</CardTitle>
      </CardHeader>
      <CardContent>
        <p className="mb-3 text-xs text-text-tertiary">
          Download the chart (.tgz) above, then run from the same directory:
        </p>
        <div className="flex flex-col gap-3">
          {commands.map((c) => (
            <div key={c.label}>
              <span className="text-xs text-text-tertiary">{c.label}</span>
              <div className="mt-1">
                <CommandLine command={c.command} />
              </div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
