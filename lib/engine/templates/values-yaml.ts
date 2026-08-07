import type { ChartIR, ServiceIR } from "../types";

/**
 * Build the plain object that gets serialized (via YAML.stringify) into
 * values.yaml. Every field consumed by templates/*.yaml must be present
 * here (even when empty/disabled) so the range-based templates never dot
 * into an undefined key.
 */
export function buildValuesObject(ir: ChartIR): Record<string, unknown> {
  const services: Record<string, unknown> = {};

  for (const svc of ir.services) {
    services[svc.name] = buildServiceValues(svc);
  }

  const persistence: Record<string, { size: string }> = {};
  for (const [volName, vol] of Object.entries(ir.sharedVolumes)) {
    persistence[volName] = { size: vol.size ?? "1Gi" };
  }

  return {
    services,
    persistence,
  };
}

function buildServiceValues(svc: ServiceIR): Record<string, unknown> {
  const firstPort = svc.containerPorts[0]?.containerPort ?? 80;

  const values: Record<string, unknown> = {
    image: {
      repository: svc.image.repository,
      tag: svc.image.tag,
      pullPolicy: svc.image.pullPolicy ?? "IfNotPresent",
    },
    replicas: svc.replicas,
    containerPorts: svc.containerPorts,
    env: svc.env,
    envSecret: svc.envSecret,
    volumes: svc.volumes,
    ingress: {
      enabled: false,
      host: "CHANGE_ME.example.com",
      path: "/",
      port: firstPort,
    },
    autoscaling: {
      enabled: false,
      minReplicas: 1,
      maxReplicas: 5,
      targetCPUUtilizationPercentage: 80,
    },
  };

  if (svc.command) values.command = svc.command;
  if (svc.args) values.args = svc.args;
  if (svc.resources) values.resources = svc.resources;
  if (svc.healthCheck) values.healthCheck = svc.healthCheck;

  return values;
}
