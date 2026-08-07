import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import type { ChartFileMap } from "@/lib/engine";

/**
 * Writes a ChartFileMap into a fresh, per-request temp directory, runs `fn`
 * against that directory, and always removes it afterward — even if `fn`
 * throws. Never reused across requests; nothing about this tool is stateful.
 */
export async function withTempChartDir<T>(
  files: ChartFileMap,
  fn: (chartDir: string) => Promise<T>
): Promise<T> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "d2h-"));
  const chartDir = path.join(root, "chart");

  try {
    await fs.mkdir(chartDir, { recursive: true, mode: 0o700 });

    for (const [relPath, content] of Object.entries(files)) {
      const target = resolveWithinDir(chartDir, relPath);
      await fs.mkdir(path.dirname(target), { recursive: true });
      await fs.writeFile(target, content, "utf8");
    }

    return await fn(chartDir);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
}

/**
 * Resolves `relPath` inside `baseDir`, rejecting any path that would escape
 * it (parent traversal, absolute paths). All chart file paths are generated
 * by our own engine, not user-controlled directly, but this stays defensive
 * since `relPath` ultimately originates from the request (chart/dockerfile
 * naming choices flow into generated file paths).
 */
function resolveWithinDir(baseDir: string, relPath: string): string {
  const resolved = path.resolve(baseDir, relPath);
  const normalizedBase = path.resolve(baseDir) + path.sep;
  if (!resolved.startsWith(normalizedBase)) {
    throw new Error(`Refusing to write outside chart directory: ${relPath}`);
  }
  return resolved;
}
