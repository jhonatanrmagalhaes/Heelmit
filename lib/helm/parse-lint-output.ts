import type { LintIssue } from "@/lib/api-types";

const ISSUE_LINE_RE = /^\[(INFO|WARNING|ERROR)\]\s*(.+)$/;

/**
 * Parses `helm lint`'s human-readable stdout into structured issues.
 * INFO-level notices (e.g. "icon is recommended") are filtered out — only
 * WARNING/ERROR are surfaced, matching the two severities the UI cares
 * about.
 */
export function parseLintOutput(stdout: string, failed: boolean): { ok: boolean; issues: LintIssue[] } {
  const issues: LintIssue[] = [];

  for (const line of stdout.split("\n")) {
    const match = line.match(ISSUE_LINE_RE);
    if (!match) continue;
    const [, severity, message] = match;
    if (severity === "INFO") continue;
    issues.push({ severity: severity as "WARNING" | "ERROR", message: message.trim() });
  }

  const hasError = issues.some((i) => i.severity === "ERROR") || (failed && issues.length === 0);
  return { ok: !hasError, issues };
}
