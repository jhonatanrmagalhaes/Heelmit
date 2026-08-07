"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";

export function CommandLine({ command }: { command: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(command);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard access can be denied by browser permissions/context;
      // failing silently is preferable to an unhandled rejection here.
    }
  };

  return (
    <div className="flex items-center justify-between gap-2 rounded-md border border-border bg-bg-elevated px-3 py-2">
      <code className="scrollbar-hidden min-w-0 flex-1 overflow-x-auto whitespace-pre font-mono text-xs text-text-primary">
        {command}
      </code>
      <button
        type="button"
        onClick={handleCopy}
        className="shrink-0 rounded-sm p-1 text-text-tertiary transition-colors duration-150 ease-out hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        aria-label="Copy command"
      >
        {copied ? <Check className="size-3.5 text-success" /> : <Copy className="size-3.5" />}
      </button>
    </div>
  );
}
