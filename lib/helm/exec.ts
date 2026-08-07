import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

const HELM_TIMEOUT_MS = 15_000;
const HELM_MAX_BUFFER = 10 * 1024 * 1024; // 10MB

export class HelmExecError extends Error {
  constructor(
    message: string,
    public readonly stdout: string,
    public readonly stderr: string
  ) {
    super(message);
    this.name = "HelmExecError";
  }
}

/**
 * Runs `helm` with a fixed argv array — never a shell-interpolated string —
 * so nothing in `args` can be interpreted as shell syntax. Every call is
 * bounded by a timeout and output size cap since each request spawns a
 * process against user-controlled (if indirectly, via the engine) input.
 */
async function runHelm(args: string[], cwd?: string): Promise<{ stdout: string; stderr: string }> {
  try {
    const { stdout, stderr } = await execFileAsync("helm", args, {
      timeout: HELM_TIMEOUT_MS,
      maxBuffer: HELM_MAX_BUFFER,
      cwd,
    });
    return { stdout, stderr };
  } catch (err) {
    const e = err as { stdout?: string; stderr?: string; message?: string; killed?: boolean; signal?: string };
    if (e.killed || e.signal === "SIGTERM") {
      throw new HelmExecError(`helm ${args[0]} timed out after ${HELM_TIMEOUT_MS}ms`, e.stdout ?? "", e.stderr ?? "");
    }
    throw new HelmExecError(
      `helm ${args.join(" ")} failed: ${e.message ?? "unknown error"}`,
      e.stdout ?? "",
      e.stderr ?? ""
    );
  }
}

export async function isHelmAvailable(): Promise<boolean> {
  try {
    await execFileAsync("helm", ["version", "--short"], { timeout: 5_000 });
    return true;
  } catch {
    return false;
  }
}

/**
 * Deliberately not `--strict` — that flag makes `helm lint` exit non-zero
 * (and thus throw here) on WARNING-level issues too, which would turn
 * routine, non-blocking notices (e.g. "image tag latest is not
 * recommended") into a hard failure of the whole /api/convert request.
 * We still parse WARNING/ERROR lines out of the output either way; only a
 * real ERROR should fail the request.
 */
export async function runHelmLint(chartDir: string): Promise<{ stdout: string; stderr: string; failed: boolean }> {
  try {
    const { stdout, stderr } = await runHelm(["lint", chartDir]);
    return { stdout, stderr, failed: false };
  } catch (err) {
    if (err instanceof HelmExecError) {
      return { stdout: err.stdout, stderr: err.stderr, failed: true };
    }
    throw err;
  }
}

/**
 * `valuesPath`, when given, is passed as a single `-f` flag — never
 * `--set` with user-controlled data, which has its own escaping footguns
 * even though `execFile` itself is shell-injection-safe.
 */
export async function runHelmTemplate(
  chartDir: string,
  releaseName: string,
  valuesPath?: string
): Promise<{ stdout: string; stderr: string }> {
  const args = ["template", releaseName, chartDir];
  if (valuesPath) args.push("-f", valuesPath);
  return runHelm(args);
}

export async function runHelmPackage(chartDir: string, destDir: string): Promise<{ stdout: string; stderr: string }> {
  return runHelm(["package", chartDir, "--destination", destDir]);
}
