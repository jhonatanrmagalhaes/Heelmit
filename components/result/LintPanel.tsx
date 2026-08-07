"use client";

import { CheckCircle2, XCircle } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { useConverterStore } from "@/lib/store/converter-store";
import type { BadgeVariant } from "@/components/ui/Badge";

export function LintPanel() {
  const result = useConverterStore((s) => s.result);
  if (!result) return null;

  const { lint, warnings } = result;

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle>Lint results</CardTitle>
        <Badge variant={lint.ok ? "success" : "danger"}>
          {lint.ok ? (
            <>
              <CheckCircle2 className="size-3" /> Passed
            </>
          ) : (
            <>
              <XCircle className="size-3" /> Failed
            </>
          )}
        </Badge>
      </CardHeader>
      <CardContent>
        {lint.issues.length === 0 ? (
          <p className="text-sm text-text-tertiary">No issues found.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {lint.issues.map((issue, i) => (
              <li key={i} className="flex items-start gap-2 text-sm">
                <Badge
                  variant={(issue.severity === "ERROR" ? "danger" : "warning") as BadgeVariant}
                  className="mt-0.5 shrink-0"
                >
                  {issue.severity}
                </Badge>
                <span className="text-text-secondary">{issue.message}</span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>

      <div className="border-t border-border px-5 py-4">
        <h4 className="text-sm font-medium text-text-primary tracking-tight">Conversion warnings</h4>
        <div className="mt-3">
          {warnings.length === 0 ? (
            <p className="text-sm text-text-tertiary">No warnings — clean conversion.</p>
          ) : (
            <ul className="flex flex-col gap-2.5">
              {warnings.map((warning, i) => (
                <li key={i} className="flex items-start gap-2.5 text-sm">
                  <span className="mt-2 size-1 shrink-0 rounded-full bg-warning" />
                  <span className="text-text-secondary">
                    {warning.serviceName && (
                      <span className="mr-1.5 font-mono text-xs text-text-tertiary">
                        [{warning.serviceName}]
                      </span>
                    )}
                    {warning.message}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </Card>
  );
}
