import type {
  ChartIR,
  ComposeFile,
  ComposeService,
  ConversionWarning,
  DockerfileMetadata,
  ServiceIR,
} from "./types";
import { sanitizeUniqueNames } from "./naming";

export const MAX_SERVICES = 50;

const SENSITIVE_ENV_NAME = /PASSWORD|SECRET|TOKEN|_KEY$/i;

/**
 * Build the intermediate representation (ChartIR) from a parsed compose
 * file and a best-effort map of Dockerfile metadata keyed by the path the
 * caller associated with each service's build context.
 */
export function buildIntermediateModel(
  compose: ComposeFile,
  dockerfiles: Map<string, DockerfileMetadata>,
): ChartIR {
  const serviceNames = Object.keys(compose.services);

  if (serviceNames.length > MAX_SERVICES) {
    throw new Error(
      `docker-compose file declares ${serviceNames.length} services, which exceeds the maximum of ${MAX_SERVICES} supported by this tool`,
    );
  }

  const warnings: ConversionWarning[] = [];
  const sanitizedNames = sanitizeUniqueNames(serviceNames);
  const sharedVolumes: Record<string, { size?: string }> = {};

  const declaredTopLevelVolumes = new Set(Object.keys(compose.volumes ?? {}));

  const services: ServiceIR[] = serviceNames.map((originalName, idx) => {
    const svc = compose.services[originalName];
    const name = sanitizedNames[idx];
    const dockerfile = matchDockerfile(svc, dockerfiles);

    return buildServiceIR({
      name,
      originalName,
      svc,
      dockerfile,
      declaredTopLevelVolumes,
      sharedVolumes,
      warnings,
    });
  });

  // depends_on: no k8s equivalent for startup ordering.
  for (const originalName of serviceNames) {
    const svc = compose.services[originalName];
    const deps = normalizeDependsOn(svc.depends_on);
    for (const dep of deps) {
      warnings.push({
        code: "DEPENDS_ON_NOT_ENFORCED",
        message: `Service "${originalName}" depends on "${dep}" in docker-compose; Kubernetes has no native startup-ordering equivalent. This dependency will not be enforced — consider readiness probes or an init container if strict ordering is required.`,
        serviceName: originalName,
      });
    }
  }

  return {
    chartName: "my-app",
    services,
    sharedVolumes,
    warnings,
  };
}

function buildServiceIR(args: {
  name: string;
  originalName: string;
  svc: ComposeService;
  dockerfile: DockerfileMetadata | undefined;
  declaredTopLevelVolumes: Set<string>;
  sharedVolumes: Record<string, { size?: string }>;
  warnings: ConversionWarning[];
}): ServiceIR {
  const { name, originalName, svc, dockerfile, declaredTopLevelVolumes, sharedVolumes, warnings } = args;

  const image = resolveImage(svc, originalName, warnings);
  // Fall back to the matched Dockerfile's EXPOSE directives when compose
  // doesn't specify ports itself (common for build-context services, and
  // the only source of port info at all when there's no compose file).
  const containerPorts = resolvePorts(
    svc.ports && svc.ports.length > 0 ? svc.ports : dockerfile?.expose
  );
  const { env, envSecret } = resolveEnv(svc, dockerfile, originalName, warnings);
  const volumes = resolveVolumes(svc.volumes, declaredTopLevelVolumes, sharedVolumes, originalName, warnings);
  const healthCheck = resolveHealthCheck(svc.healthcheck);
  const replicas = svc.deploy?.replicas ?? 1;
  const resources = resolveResources(svc.deploy?.resources?.limits);

  const entrypoint = normalizeCommandField(svc.entrypoint) ?? dockerfile?.entrypoint;
  const command = normalizeCommandField(svc.command) ?? dockerfile?.cmd;

  const ir: ServiceIR = {
    name,
    originalName,
    image,
    containerPorts,
    env,
    envSecret,
    volumes,
    replicas,
  };

  if (healthCheck) ir.healthCheck = healthCheck;
  if (resources) ir.resources = resources;
  if (entrypoint) ir.command = entrypoint;
  if (command) ir.args = command;

  return ir;
}

// ---------------------------------------------------------------------------
// Variable interpolation
// ---------------------------------------------------------------------------

const VAR_PATTERN = /\$\{([A-Za-z_][A-Za-z0-9_]*)(:-|-|:\?|\?)?([^}]*)\}/g;

/**
 * Resolve docker-compose `${VAR...}` interpolation syntax with no host
 * environment available:
 *  - `${VAR:-default}` / `${VAR-default}` -> `default`
 *  - `${VAR}` / `${VAR:?msg}` / `${VAR?msg}` -> `""`, plus an
 *    UNRESOLVED_VARIABLE warning.
 */
function resolveInterpolation(
  rawValue: string,
  serviceName: string,
  warnings: ConversionWarning[],
): string {
  // docker-compose YAML allows unquoted scalars (`PORT: 3000`, `DEBUG: true`)
  // wherever a string is expected; the YAML parser hands those back as a
  // number/boolean, not a string. Coerce here rather than assuming the
  // caller already has a real string.
  const value = typeof rawValue === "string" ? rawValue : String(rawValue ?? "");
  return value.replace(VAR_PATTERN, (_match, varName: string, operator: string | undefined, tail: string) => {
    if (operator === "-" || operator === ":-") {
      return tail;
    }
    // No operator (${VAR}), or ":?"/"?" (required-with-message) — no default available.
    warnings.push({
      code: "UNRESOLVED_VARIABLE",
      message: `Variable "${varName}" is referenced in docker-compose without a default value and no host environment is available at conversion time. Resolved to an empty string — fill in the correct value in values.yaml.`,
      serviceName,
    });
    return "";
  });
}

// ---------------------------------------------------------------------------
// Image
// ---------------------------------------------------------------------------

function resolveImage(
  svc: ComposeService,
  serviceName: string,
  warnings: ConversionWarning[],
): ServiceIR["image"] {
  if (svc.image) {
    const resolved = resolveInterpolation(svc.image, serviceName, warnings);
    return parseImageString(resolved);
  }

  // build-context service (or a service with neither image nor build,
  // which we also treat as needing a placeholder).
  warnings.push({
    code: "IMAGE_PLACEHOLDER",
    message: `Service "${serviceName}" is built from source (\`build:\`) rather than a pre-built image. This tool does not build container images — replace the placeholder repository in values.yaml with a real, published image before deploying.`,
    serviceName,
  });
  return { repository: `CHANGE_ME/${serviceName}`, tag: "latest" };
}

function parseImageString(image: string): ServiceIR["image"] {
  const lastSlash = image.lastIndexOf("/");
  const lastColon = image.lastIndexOf(":");
  if (lastColon > lastSlash) {
    return { repository: image.slice(0, lastColon), tag: image.slice(lastColon + 1) };
  }
  return { repository: image, tag: "latest" };
}

// ---------------------------------------------------------------------------
// Ports
// ---------------------------------------------------------------------------

function resolvePorts(ports: (string | number)[] | undefined): ServiceIR["containerPorts"] {
  if (!ports) return [];
  const result: ServiceIR["containerPorts"] = [];
  const seen = new Set<string>();

  for (const entry of ports) {
    const parsed = parsePortEntry(entry);
    if (!parsed) continue;
    const key = `${parsed.port}/${parsed.protocol}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push({
      name: `port-${parsed.port}`.slice(0, 15),
      containerPort: parsed.port,
      protocol: parsed.protocol,
    });
  }
  return result;
}

function parsePortEntry(entry: string | number): { port: number; protocol: "TCP" | "UDP" } | undefined {
  if (typeof entry === "number") {
    return { port: entry, protocol: "TCP" };
  }

  let str = entry.trim();
  let protocol: "TCP" | "UDP" = "TCP";
  const protoMatch = str.match(/^(.*)\/(tcp|udp)$/i);
  if (protoMatch) {
    str = protoMatch[1];
    protocol = protoMatch[2].toUpperCase() as "TCP" | "UDP";
  }

  const parts = str.split(":");
  const containerPart = parts[parts.length - 1];
  const port = parseInt(containerPart, 10);
  if (Number.isNaN(port)) return undefined;
  return { port, protocol };
}

// ---------------------------------------------------------------------------
// Environment
// ---------------------------------------------------------------------------

function resolveEnv(
  svc: ComposeService,
  dockerfile: DockerfileMetadata | undefined,
  serviceName: string,
  warnings: ConversionWarning[],
): { env: ServiceIR["env"]; envSecret: ServiceIR["envSecret"] } {
  const merged: Record<string, string> = { ...(dockerfile?.env ?? {}) };

  const composeEnv = normalizeEnvironment(svc.environment);
  for (const [key, rawValue] of Object.entries(composeEnv)) {
    merged[key] = resolveInterpolation(rawValue, serviceName, warnings);
  }

  const env: ServiceIR["env"] = [];
  const envSecret: ServiceIR["envSecret"] = [];

  for (const [name, value] of Object.entries(merged)) {
    if (SENSITIVE_ENV_NAME.test(name)) {
      envSecret.push({ name, value });
    } else {
      env.push({ name, value });
    }
  }

  return { env, envSecret };
}

function normalizeEnvironment(environment: ComposeService["environment"]): Record<string, string> {
  if (!environment) return {};
  if (Array.isArray(environment)) {
    const out: Record<string, string> = {};
    for (const rawEntry of environment) {
      const entry = typeof rawEntry === "string" ? rawEntry : String(rawEntry ?? "");
      const eqIdx = entry.indexOf("=");
      if (eqIdx === -1) {
        // "KEY" only -> would inherit from host env; none available here.
        out[entry] = "";
      } else {
        out[entry.slice(0, eqIdx)] = entry.slice(eqIdx + 1);
      }
    }
    return out;
  }

  // Map form: docker-compose allows unquoted YAML scalars as values
  // (`PORT: 3000`, `DEBUG: true`), which the YAML parser hands back as a
  // number/boolean/null rather than a string. Docker itself always sets
  // container env vars as strings, so normalize to match instead of
  // propagating a non-string into the rest of the pipeline.
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(environment)) {
    out[key] = value === null || value === undefined ? "" : String(value);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Volumes
// ---------------------------------------------------------------------------

function resolveVolumes(
  volumes: string[] | undefined,
  declaredTopLevelVolumes: Set<string>,
  sharedVolumes: Record<string, { size?: string }>,
  serviceName: string,
  warnings: ConversionWarning[],
): ServiceIR["volumes"] {
  if (!volumes) return [];
  const result: ServiceIR["volumes"] = [];

  for (const entry of volumes) {
    const parsed = parseVolumeEntry(entry);
    if (!parsed) continue;

    if (parsed.source === undefined || isBindMountSource(parsed.source)) {
      // anonymous volume or bind mount -> emptyDir
      if (parsed.source !== undefined) {
        warnings.push({
          code: "BIND_MOUNT_UNSUPPORTED",
          message: `Service "${serviceName}" mounts host path "${parsed.source}" at "${parsed.target}". Bind mounts have no cluster-portable equivalent; this was converted to a non-persistent emptyDir volume. Data written here will not survive pod restarts.`,
          serviceName,
        });
      }
      result.push({
        name: volumeMountName(parsed.source ?? parsed.target),
        mountPath: parsed.target,
        kind: "emptyDir",
      });
    } else {
      // named volume -> PVC. Key sharedVolumes by the same sanitized name
      // used for the volume mount so templates/pvc.yaml's claim name and
      // the Deployment's `volumes[].persistentVolumeClaim.claimName` agree.
      const volKey = volumeMountName(parsed.source);
      if (!sharedVolumes[volKey]) {
        sharedVolumes[volKey] = { size: "1Gi" };
      }
      result.push({
        name: volKey,
        mountPath: parsed.target,
        kind: "pvc",
        size: sharedVolumes[volKey].size,
      });
    }
  }

  return result;
}

function parseVolumeEntry(entry: string): { source?: string; target: string; mode?: string } | undefined {
  const parts = entry.split(":");
  if (parts.length === 1) {
    return { target: parts[0] };
  }
  if (parts.length === 2) {
    return { source: parts[0], target: parts[1] };
  }
  // source:target:mode (mode e.g. "ro"/"rw"), or Windows-style drive letters
  // could also introduce extra colons; take first as source, last as mode
  // if it looks like a mode flag, otherwise join the middle back together.
  const last = parts[parts.length - 1];
  if (/^(ro|rw|z|Z|cached|delegated)(,\S*)?$/.test(last)) {
    return { source: parts[0], target: parts.slice(1, -1).join(":"), mode: last };
  }
  return { source: parts[0], target: parts.slice(1).join(":") };
}

function isBindMountSource(source: string): boolean {
  return source.startsWith(".") || source.startsWith("/") || /^[A-Za-z]:[\\/]/.test(source) || source.startsWith("~");
}

function volumeMountName(source: string): string {
  const cleaned = source
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return (cleaned || "vol").slice(0, 63);
}

// ---------------------------------------------------------------------------
// Healthcheck
// ---------------------------------------------------------------------------

function resolveHealthCheck(healthcheck: ComposeService["healthcheck"]): ServiceIR["healthCheck"] | undefined {
  if (!healthcheck || !healthcheck.test) return undefined;

  const command = healthcheckTestToCommand(healthcheck.test);
  if (!command) return undefined;

  const result: NonNullable<ServiceIR["healthCheck"]> = { command };
  if (healthcheck.interval) {
    const seconds = parseDurationToSeconds(healthcheck.interval);
    if (seconds !== undefined) result.periodSeconds = seconds;
  }
  if (healthcheck.timeout) {
    const seconds = parseDurationToSeconds(healthcheck.timeout);
    if (seconds !== undefined) result.timeoutSeconds = seconds;
  }
  if (healthcheck.retries !== undefined) {
    result.failureThreshold = healthcheck.retries;
  }
  return result;
}

function healthcheckTestToCommand(test: string | string[]): string[] | undefined {
  if (typeof test === "string") {
    return ["sh", "-c", test];
  }
  if (test.length === 0) return undefined;
  const [first, ...rest] = test;
  const upperFirst = first.toUpperCase();
  if (upperFirst === "NONE") return undefined;
  if (upperFirst === "CMD-SHELL") {
    return ["sh", "-c", rest.join(" ")];
  }
  if (upperFirst === "CMD") {
    return rest;
  }
  // Unrecognized form (raw array without CMD/CMD-SHELL marker) — pass through.
  return test;
}

function parseDurationToSeconds(duration: string): number | undefined {
  const trimmed = duration.trim();
  if (/^\d+$/.test(trimmed)) return parseInt(trimmed, 10);

  const re = /(\d+(?:\.\d+)?)(h|m|s|ms)/g;
  let match: RegExpExecArray | null;
  let totalSeconds = 0;
  let matched = false;
  while ((match = re.exec(trimmed)) !== null) {
    matched = true;
    const value = parseFloat(match[1]);
    switch (match[2]) {
      case "h":
        totalSeconds += value * 3600;
        break;
      case "m":
        totalSeconds += value * 60;
        break;
      case "s":
        totalSeconds += value;
        break;
      case "ms":
        totalSeconds += value / 1000;
        break;
    }
  }
  if (!matched) return undefined;
  return Math.round(totalSeconds);
}

// ---------------------------------------------------------------------------
// Resources
// ---------------------------------------------------------------------------

function resolveResources(
  limits: { cpus?: string; memory?: string } | undefined,
): ServiceIR["resources"] | undefined {
  if (!limits || (!limits.cpus && !limits.memory)) return undefined;

  const result: NonNullable<ServiceIR["resources"]>["limits"] = {};
  if (limits.cpus) {
    result.cpu = convertCpusToK8s(limits.cpus);
  }
  if (limits.memory) {
    result.memory = convertMemoryToK8s(limits.memory);
  }
  return { limits: result };
}

function convertCpusToK8s(rawCpus: string): string {
  const cpus = typeof rawCpus === "string" ? rawCpus : String(rawCpus);
  const value = parseFloat(cpus);
  if (Number.isNaN(value)) return cpus;
  return `${Math.round(value * 1000)}m`;
}

function convertMemoryToK8s(rawMemory: string): string {
  // A bare unquoted number (`memory: 512`, no unit suffix) parses as a
  // YAML number rather than a string.
  const memory = typeof rawMemory === "string" ? rawMemory : String(rawMemory);
  const match = memory.trim().match(/^([\d.]+)\s*([A-Za-z]*)$/);
  if (!match) return memory;
  const [, numStr, unitRaw] = match;
  const unit = unitRaw.toLowerCase();

  // Already k8s-style binary suffix.
  if (unit === "ki" || unit === "mi" || unit === "gi" || unit === "ti") {
    return `${numStr}${unitRaw[0].toUpperCase()}${unitRaw.slice(1)}`;
  }

  switch (unit) {
    case "k":
    case "kb":
      return `${numStr}Ki`;
    case "m":
    case "mb":
      return `${numStr}Mi`;
    case "g":
    case "gb":
      return `${numStr}Gi`;
    case "t":
    case "tb":
      return `${numStr}Ti`;
    case "b":
    case "":
      return `${numStr}`;
    default:
      return memory;
  }
}

// ---------------------------------------------------------------------------
// Command / entrypoint
// ---------------------------------------------------------------------------

function normalizeCommandField(value: string | string[] | undefined): string[] | undefined {
  if (value === undefined || value === null) return undefined;
  if (Array.isArray(value)) return value.length > 0 ? value.map((v) => String(v)) : undefined;
  const trimmed = String(value).trim();
  if (trimmed.length === 0) return undefined;
  return ["/bin/sh", "-c", trimmed];
}

// ---------------------------------------------------------------------------
// depends_on
// ---------------------------------------------------------------------------

function normalizeDependsOn(dependsOn: ComposeService["depends_on"]): string[] {
  if (!dependsOn) return [];
  if (Array.isArray(dependsOn)) return dependsOn;
  return Object.keys(dependsOn);
}

// ---------------------------------------------------------------------------
// Dockerfile matching
// ---------------------------------------------------------------------------

function normalizePath(p: string): string {
  return p
    .replace(/\\/g, "/")
    .replace(/^\.\//, "")
    .replace(/\/+$/, "");
}

function resolveDockerfilePath(build: ComposeService["build"]): string | undefined {
  if (!build) return undefined;
  if (typeof build === "string") {
    const ctx = normalizePath(build);
    return `${ctx}/Dockerfile`;
  }
  const ctx = normalizePath(build.context ?? ".");
  const dockerfileName = build.dockerfile ?? "Dockerfile";
  return `${ctx}/${dockerfileName}`;
}

function matchDockerfile(
  svc: ComposeService,
  dockerfiles: Map<string, DockerfileMetadata>,
): DockerfileMetadata | undefined {
  const path = resolveDockerfilePath(svc.build);
  if (!path) return undefined;

  if (dockerfiles.has(path)) return dockerfiles.get(path);

  const normalizedTarget = normalizePath(path);
  for (const [key, value] of dockerfiles) {
    if (normalizePath(key) === normalizedTarget) return value;
  }
  return undefined;
}
