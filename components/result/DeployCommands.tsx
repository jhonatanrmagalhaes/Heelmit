"use client";

import { parse as parseYaml } from "yaml";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { CommandLine } from "@/components/ui/CommandLine";
import { useConverterStore } from "@/lib/store/converter-store";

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
