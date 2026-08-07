"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import dynamic from "next/dynamic";
import { AnimatePresence, motion } from "motion/react";
import { Maximize2, Minimize2 } from "lucide-react";
import { cn } from "@/lib/cn";

const OVERLAY_TRANSITION = { duration: 0.22, ease: [0.16, 1, 0.3, 1] as const };

const Editor = dynamic(() => import("@monaco-editor/react").then((mod) => mod.Editor), {
  ssr: false,
  loading: () => (
    <div className="flex h-full items-center justify-center text-sm text-text-tertiary">
      Loading editor…
    </div>
  ),
});

export interface MonacoYamlProps {
  value: string;
  onChange?: (value: string) => void;
  readOnly?: boolean;
  path?: string;
  placeholder?: string;
  /** Shown in the expanded overlay's header; falls back to `path`. */
  label?: string;
}

/** Shared read/write YAML editor used for the compose input, the rendered
 * code viewer, and the values.yaml editor — keeps Monaco config in one place. */
export function MonacoYaml({ value, onChange, readOnly = false, path, placeholder, label }: MonacoYamlProps) {
  const [isExpanded, setIsExpanded] = useState(false);

  useEffect(() => {
    if (!isExpanded) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsExpanded(false);
    };
    document.addEventListener("keydown", onKeyDown);

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [isExpanded]);

  const sharedOptions = {
    readOnly,
    fontFamily: "var(--font-geist-mono)",
    fontSize: 13,
    minimap: { enabled: false },
    scrollBeyondLastLine: false,
    padding: { top: 12, bottom: 12 },
    renderLineHighlight: readOnly ? ("none" as const) : ("line" as const),
    placeholder,
    automaticLayout: true,
    tabSize: 2,
    domReadOnly: readOnly,
    // Long compose/Dockerfile lines were running off the edge of the small
    // panel with no way to read the rest without horizontal scrolling —
    // wrap by default so the whole line is always visible.
    wordWrap: "on" as const,
    // Ctrl/Cmd+scroll while the cursor is over the editor zooms Monaco's
    // own font size instead of falling through to the browser's page
    // zoom. Without this, Ctrl+scroll here zoomed the whole page — which
    // both isn't what a code editor should do, and is what left floating
    // UI (the expand overlay) looking misaligned afterward, since the
    // page-level zoom changed out from under it.
    mouseWheelZoom: true,
  };

  return (
    <div className="relative h-full">
      <button
        type="button"
        onClick={() => setIsExpanded(true)}
        className="absolute right-2 top-2 z-10 rounded-sm border border-border bg-bg-elevated p-1.5 text-text-tertiary opacity-70 transition-opacity duration-150 ease-out hover:opacity-100 hover:text-text-primary focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        aria-label="Expand editor to full screen"
        title="Expand"
      >
        <Maximize2 className="size-3.5" />
      </button>

      <Editor path={path} language="yaml" theme="vs-dark" value={value} onChange={(v) => onChange?.(v ?? "")} options={sharedOptions} />

      {/* `document` doesn't exist during SSR; the portal's content isn't
          part of this component's local hydration diff (it mounts to a
          different DOM node entirely), so a plain typeof guard here is
          safe and avoids the "mounted" setState-in-effect anti-pattern. */}
      {typeof document !== "undefined" &&
        createPortal(
          <AnimatePresence>
            {isExpanded && (
              <motion.div
                key="overlay-backdrop"
                className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-6 backdrop-blur-sm"
                onClick={() => setIsExpanded(false)}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={OVERLAY_TRANSITION}
              >
                <motion.div
                  className={cn(
                    "flex h-full max-h-[88vh] w-full max-w-6xl flex-col overflow-hidden",
                    "rounded-lg border border-border-strong bg-bg-card shadow-2xl"
                  )}
                  onClick={(e) => e.stopPropagation()}
                  initial={{ opacity: 0, scale: 0.96, y: 8 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.96, y: 8 }}
                  transition={OVERLAY_TRANSITION}
                >
                  <div className="flex h-11 shrink-0 items-center justify-between border-b border-border px-4">
                    <span className="truncate font-mono text-xs text-text-secondary">{label ?? path}</span>
                    <button
                      type="button"
                      onClick={() => setIsExpanded(false)}
                      className="rounded-sm p-1.5 text-text-tertiary transition-colors duration-150 ease-out hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                      aria-label="Minimize editor"
                      title="Minimize"
                    >
                      <Minimize2 className="size-3.5" />
                    </button>
                  </div>
                  <div className="min-h-0 flex-1">
                    {/* Distinct model path: the compact editor above is still
                        mounted behind this overlay, and Monaco throws if two
                        Editor instances share one model URI at the same time.
                        Both stay in sync anyway since `value`/`onChange` are
                        controlled by the same parent state. */}
                    <Editor
                      path={path ? `${path}::expanded` : undefined}
                      language="yaml"
                      theme="vs-dark"
                      value={value}
                      onChange={(v) => onChange?.(v ?? "")}
                      options={{ ...sharedOptions, fontSize: 14 }}
                    />
                  </div>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </div>
  );
}
