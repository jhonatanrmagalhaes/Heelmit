"use client";

import { useState } from "react";
import { AlertCircle, Loader2 } from "lucide-react";
import { ComposeEditor } from "@/components/input/ComposeEditor";
import { DockerfileDropzone } from "@/components/input/DockerfileDropzone";
import { Button } from "@/components/ui/Button";
import { useConverterStore } from "@/lib/store/converter-store";
import { convert } from "@/lib/api/convert-client";

function Field({
  label,
  value,
  onChange,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
}) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-xs font-medium text-text-secondary">{label}</span>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="h-9 rounded-md border border-border bg-bg-elevated px-3 text-sm text-text-primary placeholder:text-text-tertiary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      />
    </label>
  );
}

export function InputStep() {
  const composeYaml = useConverterStore((s) => s.composeYaml);
  const dockerfiles = useConverterStore((s) => s.dockerfiles);
  const options = useConverterStore((s) => s.options);
  const setOptions = useConverterStore((s) => s.setOptions);
  const startConversion = useConverterStore((s) => s.startConversion);
  const conversionSucceeded = useConverterStore((s) => s.conversionSucceeded);
  const conversionFailed = useConverterStore((s) => s.conversionFailed);
  const error = useConverterStore((s) => s.error);
  const clearError = useConverterStore((s) => s.clearError);

  const [validationError, setValidationError] = useState<string | null>(null);
  const [isConverting, setIsConverting] = useState(false);

  const handleConvert = async () => {
    clearError();
    if (!composeYaml.trim() && dockerfiles.length === 0) {
      setValidationError("Paste a docker-compose.yml, or drop in at least one Dockerfile, before converting.");
      return;
    }
    setValidationError(null);
    setIsConverting(true);
    startConversion();
    try {
      const result = await convert({
        composeYaml,
        dockerfiles,
        options,
        valuesYamlOverride: null,
      });
      conversionSucceeded(result);
    } catch (err) {
      conversionFailed(err instanceof Error ? err.message : "Conversion failed. Please try again.");
    } finally {
      setIsConverting(false);
    }
  };

  const displayedError = validationError ?? error;

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-6 py-10">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight text-text-primary">
          Bring your project
        </h2>
        <p className="mt-1 text-sm text-text-secondary">
          Paste a compose file and drop in any Dockerfiles it references — or
          just drop in one or more Dockerfiles on their own, no compose file needed.
        </p>
      </div>

      {displayedError && (
        <div className="flex items-start gap-2 rounded-md border border-danger/30 bg-danger-subtle px-4 py-3 text-sm text-danger">
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <span>{displayedError}</span>
        </div>
      )}

      <div className="grid flex-1 grid-cols-1 gap-6 lg:grid-cols-[1.4fr_1fr]">
        <div className="min-h-80">
          <ComposeEditor />
        </div>
        <DockerfileDropzone />
      </div>

      <div className="border-t border-border pt-6">
        <h3 className="text-sm font-medium text-text-primary">Chart options</h3>
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Field
            label="Chart name"
            value={options.chartName}
            onChange={(v) => setOptions({ chartName: v })}
            placeholder="my-app"
          />
          <Field
            label="Chart version"
            value={options.chartVersion}
            onChange={(v) => setOptions({ chartVersion: v })}
            placeholder="0.1.0"
          />
          <Field
            label="App version"
            value={options.appVersion}
            onChange={(v) => setOptions({ appVersion: v })}
            placeholder="1.0.0"
          />
        </div>
        <div className="mt-4">
          <Field
            label="Description (optional)"
            value={options.description ?? ""}
            onChange={(v) => setOptions({ description: v })}
            placeholder="A Helm chart for my-app"
          />
        </div>
      </div>

      <div className="flex justify-end">
        <Button size="lg" onClick={handleConvert} disabled={isConverting}>
          {isConverting && <Loader2 className="size-4 animate-spin" />}
          Convert to Helm chart
        </Button>
      </div>
    </div>
  );
}
