"use client";

import { useState } from "react";
import { ChevronDown, ChevronRight, File, Folder } from "lucide-react";
import type { ChartFileMap, RenderedManifest } from "@/lib/api-types";
import { useConverterStore } from "@/lib/store/converter-store";
import { Tabs } from "@/components/ui/Tabs";
import { cn } from "@/lib/cn";

interface FolderNode {
  type: "folder";
  name: string;
  children: TreeNode[];
}

interface FileNode {
  type: "file";
  name: string;
  /** key used to look up content: chart file path, or rendered manifest id */
  key: string;
}

type TreeNode = FolderNode | FileNode;

function buildSourceTree(files: ChartFileMap): TreeNode[] {
  const root: FolderNode = { type: "folder", name: "", children: [] };

  for (const path of Object.keys(files).sort()) {
    const parts = path.split("/");
    let cursor = root;
    parts.forEach((part, i) => {
      const isLeaf = i === parts.length - 1;
      if (isLeaf) {
        cursor.children.push({ type: "file", name: part, key: path });
        return;
      }
      let next = cursor.children.find(
        (c): c is FolderNode => c.type === "folder" && c.name === part
      );
      if (!next) {
        next = { type: "folder", name: part, children: [] };
        cursor.children.push(next);
      }
      cursor = next;
    });
  }

  return root.children;
}

function buildRenderedTree(manifests: RenderedManifest[]): TreeNode[] {
  const byKind = new Map<string, RenderedManifest[]>();
  for (const m of manifests) {
    const list = byKind.get(m.kind) ?? [];
    list.push(m);
    byKind.set(m.kind, list);
  }

  return [...byKind.keys()].sort().map((kind) => ({
    type: "folder" as const,
    name: kind,
    children: (byKind.get(kind) ?? [])
      .slice()
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((m) => ({ type: "file" as const, name: `${m.name}.yaml`, key: m.id })),
  }));
}

function TreeBranch({
  nodes,
  depth,
  selectedKey,
  onSelect,
}: {
  nodes: TreeNode[];
  depth: number;
  selectedKey: string | null;
  onSelect: (key: string) => void;
}) {
  return (
    <>
      {nodes.map((node) =>
        node.type === "folder" ? (
          <FolderRow
            key={node.name}
            node={node}
            depth={depth}
            selectedKey={selectedKey}
            onSelect={onSelect}
          />
        ) : (
          <button
            key={node.key}
            type="button"
            onClick={() => onSelect(node.key)}
            style={{ paddingLeft: `${depth * 14 + 28}px` }}
            className={cn(
              "flex w-full items-center gap-1.5 rounded-sm py-1 pr-2 text-left font-mono text-xs transition-colors duration-150 ease-out",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-inset",
              node.key === selectedKey
                ? "bg-accent-subtle text-accent"
                : "text-text-secondary hover:bg-bg-hover hover:text-text-primary"
            )}
          >
            <File className="size-3.5 shrink-0" />
            <span className="truncate">{node.name}</span>
          </button>
        )
      )}
    </>
  );
}

function FolderRow({
  node,
  depth,
  selectedKey,
  onSelect,
}: {
  node: FolderNode;
  depth: number;
  selectedKey: string | null;
  onSelect: (key: string) => void;
}) {
  const [open, setOpen] = useState(true);
  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        style={{ paddingLeft: `${depth * 14 + 8}px` }}
        className="flex w-full items-center gap-1 rounded-sm py-1 pr-2 text-left font-mono text-xs text-text-secondary transition-colors duration-150 ease-out hover:bg-bg-hover hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-inset"
      >
        {open ? (
          <ChevronDown className="size-3.5 shrink-0" />
        ) : (
          <ChevronRight className="size-3.5 shrink-0" />
        )}
        <Folder className="size-3.5 shrink-0" />
        <span className="truncate">{node.name}</span>
      </button>
      {open && (
        <TreeBranch
          nodes={node.children}
          depth={depth + 1}
          selectedKey={selectedKey}
          onSelect={onSelect}
        />
      )}
    </div>
  );
}

export function FileTree() {
  const result = useConverterStore((s) => s.result);
  const activeResultTab = useConverterStore((s) => s.activeResultTab);
  const setActiveResultTab = useConverterStore((s) => s.setActiveResultTab);
  const selectedFile = useConverterStore((s) => s.selectedFile);
  const setSelectedFile = useConverterStore((s) => s.setSelectedFile);

  if (!result) return null;

  const tree =
    activeResultTab === "source"
      ? buildSourceTree(result.chart.files)
      : buildRenderedTree(result.rendered.manifests);

  const selectedKey = selectedFile?.tab === activeResultTab ? selectedFile.key : null;

  return (
    <div className="flex h-full flex-col">
      <div className="shrink-0 border-b border-border p-3">
        <Tabs
          items={[
            { value: "source", label: "Chart source" },
            { value: "rendered", label: "Rendered output" },
          ]}
          value={activeResultTab}
          onChange={(v) => setActiveResultTab(v as "source" | "rendered")}
          className="w-full"
        />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto py-2">
        <TreeBranch
          nodes={tree}
          depth={0}
          selectedKey={selectedKey}
          onSelect={(key) => setSelectedFile({ tab: activeResultTab, key })}
        />
      </div>
    </div>
  );
}
