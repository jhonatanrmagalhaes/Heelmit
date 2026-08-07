// Kubernetes-safe name sanitization.

/**
 * Sanitize an arbitrary string into a k8s-safe DNS-1123 label-ish name:
 * lowercase, `_`/spaces -> `-`, strip anything outside [a-z0-9-], strip
 * leading/trailing `-`, truncate to 63 chars. Never returns an empty
 * string (falls back to "svc").
 */
export function sanitizeK8sName(input: string): string {
  let name = input.toLowerCase();
  name = name.replace(/[_\s]+/g, "-");
  name = name.replace(/[^a-z0-9-]/g, "");
  name = name.replace(/^-+/, "").replace(/-+$/, "");
  name = name.slice(0, 63);
  name = name.replace(/-+$/, ""); // truncation may re-expose a trailing dash
  if (name.length === 0) name = "svc";
  return name;
}

/**
 * Sanitize a list of names, de-duplicating collisions by suffixing
 * `-2`, `-3`, etc. Preserves input order.
 */
export function sanitizeUniqueNames(inputs: string[]): string[] {
  const seen = new Map<string, number>();
  const result: string[] = [];
  for (const input of inputs) {
    const base = sanitizeK8sName(input);
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    if (count === 0) {
      result.push(base);
    } else {
      const suffix = `-${count + 1}`;
      const truncatedBase = base.slice(0, 63 - suffix.length).replace(/-+$/, "");
      result.push(`${truncatedBase}${suffix}`);
    }
  }
  return result;
}
