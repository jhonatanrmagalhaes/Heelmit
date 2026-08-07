"use client";

import { useCallback, useRef, useState } from "react";
import type { DragEvent } from "react";
import { File, X } from "lucide-react";
import { useConverterStore } from "@/lib/store/converter-store";
import { cn } from "@/lib/cn";

const COMPOSE_FILENAME_RE = /^docker-compose(\..+)?\.ya?ml$|^compose(\..+)?\.ya?ml$/i;

function isComposeFile(filename: string) {
  return COMPOSE_FILENAME_RE.test(filename);
}

export function DockerfileDropzone() {
  const dockerfiles = useConverterStore((s) => s.dockerfiles);
  const addDockerfiles = useConverterStore((s) => s.addDockerfiles);
  const removeDockerfile = useConverterStore((s) => s.removeDockerfile);
  const setComposeYaml = useConverterStore((s) => s.setComposeYaml);

  const [isDragOver, setIsDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const files = Array.from(fileList);
      const dockerfileEntries: { path: string; content: string }[] = [];

      for (const file of files) {
        const content = await file.text();
        if (isComposeFile(file.name)) {
          setComposeYaml(content);
        } else {
          dockerfileEntries.push({ path: file.name, content });
        }
      }

      if (dockerfileEntries.length > 0) {
        addDockerfiles(dockerfileEntries);
      }
    },
    [addDockerfiles, setComposeYaml]
  );

  const onDrop = useCallback(
    (e: DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      setIsDragOver(false);
      if (e.dataTransfer.files?.length) {
        void handleFiles(e.dataTransfer.files);
      }
    },
    [handleFiles]
  );

  return (
    <div className="flex h-full flex-col gap-3">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragOver(true);
        }}
        onDragLeave={() => setIsDragOver(false)}
        onDrop={onDrop}
        onClick={() => inputRef.current?.click()}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") inputRef.current?.click();
        }}
        className={cn(
          "flex flex-1 min-h-32 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-lg border px-4 py-6 text-center transition-[border-color,background-color,box-shadow] duration-150 ease-out",
          isDragOver
            ? "border-accent bg-accent-subtle shadow-[0_0_16px_rgba(29,155,240,0.35)]"
            : "border-border hover:border-border-strong hover:bg-bg-hover",
          // `:focus` (not `:focus-visible`) so a plain click shows the same
          // glow as the compose editor gets on click — focus-visible's
          // mouse-click suppression heuristic was hiding it here.
          "focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent focus:shadow-[0_0_16px_rgba(29,155,240,0.35)]"
        )}
      >
        <div className="text-sm text-text-secondary">
          <span className="text-accent">Click to upload</span> or drag and drop Dockerfiles
        </div>
        <div className="text-xs text-text-tertiary">
          A docker-compose.yml works here too — it&rsquo;s detected automatically
        </div>
        <input
          ref={inputRef}
          type="file"
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files?.length) void handleFiles(e.target.files);
            e.target.value = "";
          }}
        />
      </div>

      {dockerfiles.length > 0 && (
        <ul className="flex flex-col gap-1">
          {dockerfiles.map((file) => (
            <li
              key={file.path}
              className="flex items-center justify-between rounded-md border border-border bg-bg-elevated px-3 py-2"
            >
              <span className="flex items-center gap-2 min-w-0 font-mono text-xs text-text-primary">
                <File className="size-3.5 shrink-0 text-text-tertiary" />
                <span className="truncate">{file.path}</span>
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  removeDockerfile(file.path);
                }}
                className="ml-2 shrink-0 rounded-sm p-1 text-text-tertiary transition-colors duration-150 ease-out hover:text-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                aria-label={`Remove ${file.path}`}
              >
                <X className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
