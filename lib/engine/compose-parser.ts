import { parseYaml } from "./yaml-utils";
import type { ComposeFile, ConversionWarning } from "./types";

/**
 * Parse a docker-compose YAML document into a ComposeFile.
 * Throws a descriptive Error on genuinely malformed YAML or a missing
 * `services:` key.
 */
export function parseCompose(yamlText: string): { compose: ComposeFile; warnings: ConversionWarning[] } {
  const warnings: ConversionWarning[] = [];

  let parsed: unknown;
  try {
    parsed = parseYaml(yamlText);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(`Failed to parse docker-compose YAML: ${msg}`);
  }

  if (parsed === null || parsed === undefined) {
    throw new Error("docker-compose file is empty");
  }

  if (typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("docker-compose file must be a YAML mapping at the top level");
  }

  const doc = parsed as Record<string, unknown>;

  if (!("services" in doc) || doc.services === null || doc.services === undefined) {
    throw new Error("docker-compose file is missing a top-level `services:` key");
  }

  if (typeof doc.services !== "object" || Array.isArray(doc.services)) {
    throw new Error("`services:` must be a mapping of service name to service definition");
  }

  const services = doc.services as Record<string, unknown>;
  const normalizedServices: Record<string, ComposeFile["services"][string]> = {};
  for (const [name, value] of Object.entries(services)) {
    if (value === null || typeof value !== "object" || Array.isArray(value)) {
      throw new Error(`Service \`${name}\` must be a mapping`);
    }
    normalizedServices[name] = value as ComposeFile["services"][string];
  }

  const compose: ComposeFile = {
    services: normalizedServices,
  };

  if ("volumes" in doc && doc.volumes && typeof doc.volumes === "object" && !Array.isArray(doc.volumes)) {
    compose.volumes = doc.volumes as Record<string, unknown>;
  }

  return { compose, warnings };
}
