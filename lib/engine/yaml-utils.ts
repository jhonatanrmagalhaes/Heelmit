// Thin wrappers around the `yaml` package. All YAML that embeds
// user-controlled data MUST go through `toYaml` (never hand-templated
// strings) so structural characters in user values can't corrupt output.

import { parse as parseYamlRaw, stringify as stringifyYamlRaw } from "yaml";

export function parseYaml(text: string): unknown {
  return parseYamlRaw(text);
}

export function toYaml(value: unknown): string {
  return stringifyYamlRaw(value, {
    lineWidth: 0,
    // Always double-quote string scalars (but not object keys, and not
    // actual booleans/numbers). This is deliberate, not cosmetic: Helm
    // parses values.yaml with Go's YAML 1.1 decoder, which treats bare
    // `yes`/`no`/`on`/`off`/`y`/`n` (and more) as booleans, unlike the
    // YAML 1.2 rules this `yaml` package follows when deciding whether a
    // plain scalar needs quoting. A compose value like
    // `command: ["redis-server", "--appendonly", "yes"]` would otherwise
    // round-trip through our generated values.yaml as boolean `true` by
    // the time Helm reads it. Quoting every string scalar sidesteps the
    // whole YAML-1.1-vs-1.2 ambiguity (booleans, `null`, sexagesimals,
    // numeric-looking strings, etc.) rather than trying to enumerate it.
    defaultStringType: "QUOTE_DOUBLE",
    defaultKeyType: "PLAIN",
  });
}
