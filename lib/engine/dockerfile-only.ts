import type { ComposeFile, ComposeService } from "./types";

/**
 * Synthesizes a minimal ComposeFile from Dockerfiles alone, for projects
 * that have no docker-compose.yml at all — each Dockerfile becomes its own
 * service with a `build:` pointing back at itself, so the existing
 * compose+Dockerfile pipeline (buildIntermediateModel, matchDockerfile)
 * runs completely unmodified downstream; this is the only place that needs
 * to know "there was no compose file."
 */
export function synthesizeComposeFromDockerfiles(
  dockerfiles: { path: string; content: string }[]
): ComposeFile {
  const services: Record<string, ComposeService> = {};
  const usedNames = new Set<string>();

  for (const df of dockerfiles) {
    const { context, dockerfile } = splitDockerfilePath(df.path);
    const name = uniqueServiceName(serviceNameFromPath(context, dockerfile), usedNames);
    services[name] = { build: { context, dockerfile } };
  }

  return { services };
}

function splitDockerfilePath(path: string): { context: string; dockerfile: string } {
  const normalized = path.replace(/\\/g, "/");
  const idx = normalized.lastIndexOf("/");
  if (idx === -1) return { context: ".", dockerfile: normalized };
  return { context: normalized.slice(0, idx) || ".", dockerfile: normalized.slice(idx + 1) };
}

function serviceNameFromPath(context: string, dockerfile: string): string {
  if (context !== ".") {
    const parts = context.split("/").filter(Boolean);
    if (parts.length > 0) return parts[parts.length - 1];
  }
  // Bare "Dockerfile" at the root -> no directory to name it after; fall
  // back to whatever distinguishes the filename itself, e.g.
  // "Dockerfile.prod" -> "prod". A plain "Dockerfile" becomes "app".
  const stripped = dockerfile.replace(/^Dockerfile\.?/i, "").replace(/\.dockerfile$/i, "");
  return stripped || "app";
}

function uniqueServiceName(base: string, used: Set<string>): string {
  let candidate = base;
  let n = 2;
  while (used.has(candidate)) {
    candidate = `${base}-${n++}`;
  }
  used.add(candidate);
  return candidate;
}

/**
 * Heuristic for the compose paste box: a user may paste raw Dockerfile
 * content there instead of a docker-compose.yml (there's only one paste
 * surface in the UI). A real Dockerfile's first non-comment, non-blank
 * instruction is always ARG or FROM — that's specific enough to not
 * false-positive on YAML, which would fail this check and fall through to
 * the normal (and still correct) compose parse-error path.
 */
export function looksLikeDockerfile(text: string): boolean {
  for (const rawLine of text.split(/\r\n|\r|\n/)) {
    const line = rawLine.trim();
    if (line.length === 0 || line.startsWith("#")) continue;
    return /^(ARG|FROM)\s+\S/i.test(line);
  }
  return false;
}
