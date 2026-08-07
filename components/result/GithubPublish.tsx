"use client";

import { useState } from "react";
import { CheckCircle2, ExternalLink, Info, KeyRound, Lock, UploadCloud } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { CommandLine } from "@/components/ui/CommandLine";
import { useConverterStore } from "@/lib/store/converter-store";
import type { ApiErrorBody, PublishResponse } from "@/lib/api-types";

async function publishToGithub(
  composeYaml: string,
  dockerfiles: { path: string; content: string }[],
  options: { chartName: string; chartVersion: string; appVersion: string; description?: string },
  valuesYamlOverride: string | null,
  githubToken: string
): Promise<PublishResponse> {
  const res = await fetch("/api/github/publish", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ composeYaml, dockerfiles, options, valuesYamlOverride, githubToken }),
  });

  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as ApiErrorBody | null;
    throw new Error(body?.error?.message ?? `Push failed (${res.status})`);
  }

  return (await res.json()) as PublishResponse;
}

/**
 * Lives in the scrollable right rail, not the header — its content grows
 * (token field -> link -> success panel with a command line and a note),
 * and the header is a slim single-line toolbar that isn't built to absorb
 * that. Putting it here also puts it next to DeployCommands, which is the
 * natural neighbor: one shows local install commands, this one publishes
 * and shows a hosted one.
 */
export function GithubPublish() {
  const result = useConverterStore((s) => s.result);
  const composeYaml = useConverterStore((s) => s.composeYaml);
  const dockerfiles = useConverterStore((s) => s.dockerfiles);
  const options = useConverterStore((s) => s.options);
  const valuesYamlOverride = useConverterStore((s) => s.valuesYamlOverride);
  const githubToken = useConverterStore((s) => s.githubToken);
  const setGithubToken = useConverterStore((s) => s.setGithubToken);
  const publishResult = useConverterStore((s) => s.publishResult);
  const setPublishResult = useConverterStore((s) => s.setPublishResult);

  const [note, setNote] = useState<string | null>(null);
  const [isPublishing, setIsPublishing] = useState(false);

  if (!result) return null;

  const currentValues = valuesYamlOverride ?? result.chart.files["values.yaml"] ?? null;

  const handlePublish = async () => {
    const token = githubToken?.trim();
    if (!token) return;
    setNote(null);
    setIsPublishing(true);
    try {
      const published = await publishToGithub(composeYaml, dockerfiles, options, currentValues, token);
      setPublishResult(published);
    } catch (err) {
      setNote(err instanceof Error ? err.message : "Push to GitHub failed.");
    } finally {
      setIsPublishing(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Push to GHCR</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <p className="text-xs text-text-tertiary">Publish this chart to your own free GitHub Container Registry.</p>

        <div className="relative">
          <KeyRound className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-text-tertiary" />
          <input
            type="password"
            value={githubToken ?? ""}
            onChange={(e) => setGithubToken(e.target.value || null)}
            placeholder="GitHub PAT (write:packages scope)"
            className="h-9 w-full rounded-md border border-border bg-bg-elevated py-1.5 pl-8 pr-3 text-sm text-text-primary placeholder:text-text-tertiary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          />
        </div>

        <div className="flex items-center justify-between gap-2">
          <a
            href="https://github.com/settings/tokens/new?scopes=write:packages&description=Heelmit%20GHCR%20push"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs text-accent transition-colors duration-150 ease-out hover:text-accent-hover"
          >
            Generate a token on GitHub
            <ExternalLink className="size-3" />
          </a>
          <Button size="sm" variant="secondary" onClick={handlePublish} disabled={!githubToken?.trim() || isPublishing}>
            <UploadCloud className="size-3.5" />
            Push to GHCR
          </Button>
        </div>

        {note && (
          <div className="flex items-start gap-2 rounded-md border border-danger/30 bg-danger-subtle px-3 py-2 text-xs text-danger">
            <Info className="mt-0.5 size-3.5 shrink-0" />
            <span>{note}</span>
          </div>
        )}

        {publishResult && (
          <div className="flex flex-col gap-2 rounded-md border border-success/30 bg-success-subtle px-3 py-3">
            <div className="flex items-center gap-2 text-xs text-success">
              <CheckCircle2 className="size-3.5 shrink-0" />
              <span>Pushed to {publishResult.ociReference}</span>
            </div>
            <CommandLine command={publishResult.installCommand} />
            <div className="flex items-start gap-2 text-xs text-text-tertiary">
              <Lock className="mt-0.5 size-3 shrink-0" />
              <span>
                GHCR packages are private by default — make it public in the package&rsquo;s GitHub settings if
                others need to install it.
              </span>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
