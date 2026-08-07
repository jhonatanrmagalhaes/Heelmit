import { parse as parseYamlDoc } from "yaml";
import type { RenderedManifest } from "@/lib/api-types";

const SOURCE_LINE_RE = /^#\s*Source:\s*(.+)$/m;

/**
 * Splits `helm template`'s combined multi-document stdout into individual
 * rendered manifests, each labeled with the template file it came from.
 *
 * One template with `{{- range }}` produces multiple documents all
 * reporting the same `# Source:` line, so `id` includes apiVersion/kind/
 * namespace/name to stay unique per rendered object, not per template.
 */
export function splitRenderedManifests(stdout: string): RenderedManifest[] {
  const chunks = stdout.split(/^---\s*$/m);
  const manifests: RenderedManifest[] = [];

  for (const rawChunk of chunks) {
    if (!rawChunk.trim()) continue;

    const sourceMatch = rawChunk.match(SOURCE_LINE_RE);
    const sourceTemplate = sourceMatch ? stripChartPrefix(sourceMatch[1].trim()) : "unknown";

    const body = rawChunk.replace(SOURCE_LINE_RE, "").replace(/^\s*\n/, "");

    let doc: unknown;
    try {
      doc = parseYamlDoc(body);
    } catch {
      // A malformed rendered doc is a real bug in our templates, not
      // something to silently swallow — but don't let one bad doc take
      // down the whole preview either.
      continue;
    }

    // {{- if }} guards that render nothing (e.g. a disabled ingress.yaml)
    // produce a whitespace-only chunk that parses to null/undefined.
    if (doc === null || doc === undefined || typeof doc !== "object") continue;

    const obj = doc as Record<string, unknown>;
    const apiVersion = String(obj.apiVersion ?? "");
    const kind = String(obj.kind ?? "");
    const metadata = (obj.metadata as Record<string, unknown> | undefined) ?? {};
    const name = String(metadata.name ?? "");
    const namespace = typeof metadata.namespace === "string" ? metadata.namespace : null;

    if (!kind || !name) continue;

    manifests.push({
      id: `${apiVersion}|${kind}|${namespace ?? ""}|${name}`,
      apiVersion,
      kind,
      name,
      namespace,
      sourceTemplate,
      yaml: body.trim(),
    });
  }

  return manifests;
}

function stripChartPrefix(sourcePath: string): string {
  const idx = sourcePath.indexOf("/");
  return idx === -1 ? sourcePath : sourcePath.slice(idx + 1);
}
