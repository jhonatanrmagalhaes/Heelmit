// Pure TypeScript types for the Heelmit conversion engine.
// Zero dependency on React/Next.js. These are internal engine types —
// separate from the wire contract in `lib/api-types.ts`.

export interface ComposeService {
  image?: string;
  build?: string | { context: string; dockerfile?: string };
  ports?: (string | number)[];
  environment?: Record<string, string> | string[];
  env_file?: string | string[];
  volumes?: string[];
  networks?: string[];
  depends_on?: string[] | Record<string, { condition?: string }>;
  healthcheck?: {
    test?: string | string[];
    interval?: string;
    timeout?: string;
    retries?: number;
  };
  command?: string | string[];
  entrypoint?: string | string[];
  restart?: string;
  deploy?: {
    replicas?: number;
    resources?: {
      limits?: { cpus?: string; memory?: string };
      reservations?: { cpus?: string; memory?: string };
    };
  };
  labels?: Record<string, string> | string[];
}

export interface ComposeFile {
  services: Record<string, ComposeService>;
  volumes?: Record<string, unknown>;
}

export interface DockerfileMetadata {
  expose: number[];
  env: Record<string, string>;
  workdir?: string;
  cmd?: string[];
  entrypoint?: string[];
  user?: string;
}

export interface ServiceIR {
  name: string; // sanitized k8s-safe name
  originalName: string; // original compose key
  image: { repository: string; tag: string; pullPolicy?: string };
  containerPorts: { name: string; containerPort: number; protocol?: "TCP" | "UDP" }[];
  env: { name: string; value: string }[];
  envSecret: { name: string; value: string }[]; // routed here instead of `env` when sensitive
  volumes: { name: string; mountPath: string; kind: "emptyDir" | "pvc"; size?: string }[];
  healthCheck?: { command: string[]; periodSeconds?: number; timeoutSeconds?: number; failureThreshold?: number };
  replicas: number;
  resources?: { limits?: { cpu?: string; memory?: string } };
  command?: string[];
  args?: string[];
}

export interface ConversionWarning {
  code: string;
  message: string;
  serviceName?: string;
}

export interface ChartIR {
  chartName: string;
  services: ServiceIR[];
  sharedVolumes: Record<string, { size?: string }>;
  warnings: ConversionWarning[];
}

export type ChartFileMap = Record<string, string>;

export interface ChartOptions {
  chartName: string;
  chartVersion: string;
  appVersion: string;
  description?: string;
}
