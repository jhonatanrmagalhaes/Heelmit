import { describe, expect, it } from "vitest";
import { buildIntermediateModel, MAX_SERVICES } from "../model-builder";
import type { ComposeFile, DockerfileMetadata } from "../types";

function build(compose: ComposeFile, dockerfiles: Map<string, DockerfileMetadata> = new Map()) {
  return buildIntermediateModel(compose, dockerfiles);
}

describe("buildIntermediateModel", () => {
  it("rule 1: routes sensitive env var names into envSecret", () => {
    const ir = build({
      services: {
        app: {
          image: "app:latest",
          environment: {
            DB_PASSWORD: "x",
            API_SECRET: "y",
            AUTH_TOKEN: "z",
            STRIPE_KEY: "w",
            REGULAR_VAR: "v",
          },
        },
      },
    });
    const svc = ir.services[0];
    expect(svc.envSecret.map((e) => e.name).sort()).toEqual(["API_SECRET", "AUTH_TOKEN", "DB_PASSWORD", "STRIPE_KEY"]);
    expect(svc.env.map((e) => e.name)).toEqual(["REGULAR_VAR"]);
  });

  it("rule 2: resolves ${VAR:-default} and ${VAR-default} to the default with no warning", () => {
    const ir = build({
      services: {
        app: {
          image: "app:latest",
          environment: {
            A: "${FOO:-bar}",
            B: "${FOO-baz}",
          },
        },
      },
    });
    const svc = ir.services[0];
    expect(svc.env.find((e) => e.name === "A")?.value).toBe("bar");
    expect(svc.env.find((e) => e.name === "B")?.value).toBe("baz");
    expect(ir.warnings.filter((w) => w.code === "UNRESOLVED_VARIABLE")).toEqual([]);
  });

  it("rule 2: resolves ${VAR}/${VAR:?msg}/${VAR?msg} to empty string with UNRESOLVED_VARIABLE warning", () => {
    const ir = build({
      services: {
        app: {
          image: "app:latest",
          environment: {
            A: "${FOO}",
            B: "${FOO:?required}",
            C: "${FOO?required}",
          },
        },
      },
    });
    const svc = ir.services[0];
    expect(svc.env.find((e) => e.name === "A")?.value).toBe("");
    expect(svc.env.find((e) => e.name === "B")?.value).toBe("");
    expect(svc.env.find((e) => e.name === "C")?.value).toBe("");
    const warnings = ir.warnings.filter((w) => w.code === "UNRESOLVED_VARIABLE");
    expect(warnings).toHaveLength(3);
    expect(warnings[0].serviceName).toBe("app");
  });

  it("rule 3: emits DEPENDS_ON_NOT_ENFORCED per dependency edge (array form)", () => {
    const ir = build({
      services: {
        api: { image: "api:latest", depends_on: ["postgres", "redis"] },
        postgres: { image: "postgres:16" },
        redis: { image: "redis:7" },
      },
    });
    const warnings = ir.warnings.filter((w) => w.code === "DEPENDS_ON_NOT_ENFORCED");
    expect(warnings).toHaveLength(2);
    expect(warnings.map((w) => w.serviceName)).toEqual(["api", "api"]);
  });

  it("rule 3: emits DEPENDS_ON_NOT_ENFORCED per dependency edge (map-with-condition form)", () => {
    const ir = build({
      services: {
        web: { image: "web:latest", depends_on: { api: { condition: "service_healthy" } } },
        api: { image: "api:latest" },
      },
    });
    const warnings = ir.warnings.filter((w) => w.code === "DEPENDS_ON_NOT_ENFORCED");
    expect(warnings).toHaveLength(1);
    expect(warnings[0].serviceName).toBe("web");
  });

  it("rule 4: maps a bind mount to emptyDir with a BIND_MOUNT_UNSUPPORTED warning", () => {
    const ir = build({
      services: {
        api: { image: "api:latest", volumes: ["./api/uploads:/app/uploads"] },
      },
    });
    const svc = ir.services[0];
    expect(svc.volumes).toEqual([{ name: "api-uploads", mountPath: "/app/uploads", kind: "emptyDir" }]);
    const warnings = ir.warnings.filter((w) => w.code === "BIND_MOUNT_UNSUPPORTED");
    expect(warnings).toHaveLength(1);
    expect(warnings[0].serviceName).toBe("api");
  });

  it("rule 4: an absolute host path is also treated as a bind mount", () => {
    const ir = build({
      services: {
        api: { image: "api:latest", volumes: ["/var/host/data:/data"] },
      },
    });
    expect(ir.services[0].volumes[0].kind).toBe("emptyDir");
  });

  it("rule 5: maps a named volume to a PVC-backed mount and tracks it in sharedVolumes", () => {
    const ir = build({
      services: {
        postgres: { image: "postgres:16", volumes: ["pgdata:/var/lib/postgresql/data"] },
      },
      volumes: { pgdata: {} },
    });
    const svc = ir.services[0];
    expect(svc.volumes).toEqual([
      { name: "pgdata", mountPath: "/var/lib/postgresql/data", kind: "pvc", size: "1Gi" },
    ]);
    expect(ir.sharedVolumes).toEqual({ pgdata: { size: "1Gi" } });
  });

  it("rule 6: converts deploy.resources.limits cpus and memory to k8s units", () => {
    const ir = build({
      services: {
        api: {
          image: "api:latest",
          deploy: { resources: { limits: { cpus: "0.5", memory: "512M" } } },
        },
      },
    });
    expect(ir.services[0].resources).toEqual({ limits: { cpu: "500m", memory: "512Mi" } });
  });

  it("rule 6: converts G/GB memory suffix to Gi", () => {
    const ir = build({
      services: {
        api: { image: "api:latest", deploy: { resources: { limits: { memory: "1G" } } } },
      },
    });
    expect(ir.services[0].resources?.limits?.memory).toBe("1Gi");
  });

  it("rule 7: build-context services without an explicit image get a CHANGE_ME placeholder + IMAGE_PLACEHOLDER warning", () => {
    const ir = build({
      services: {
        web: { build: { context: "./web" } },
      },
    });
    const svc = ir.services[0];
    expect(svc.image).toEqual({ repository: "CHANGE_ME/web", tag: "latest" });
    const warnings = ir.warnings.filter((w) => w.code === "IMAGE_PLACEHOLDER");
    expect(warnings).toHaveLength(1);
    expect(warnings[0].serviceName).toBe("web");
  });

  it("rule 8: ports use the container-side port only, for host:container and bare-container forms", () => {
    const ir = build({
      services: {
        app: { image: "app:latest", ports: ["8080:80", "3000", "9000:9000/udp"] },
      },
    });
    const ports = ir.services[0].containerPorts;
    expect(ports).toEqual([
      { name: "port-80", containerPort: 80, protocol: "TCP" },
      { name: "port-3000", containerPort: 3000, protocol: "TCP" },
      { name: "port-9000", containerPort: 9000, protocol: "UDP" },
    ]);
  });

  it("rule 9: healthcheck CMD form strips the leading CMD marker", () => {
    const ir = build({
      services: {
        api: {
          image: "api:latest",
          healthcheck: { test: ["CMD", "curl", "-f", "http://localhost/health"] },
        },
      },
    });
    expect(ir.services[0].healthCheck?.command).toEqual(["curl", "-f", "http://localhost/health"]);
  });

  it("rule 9: healthcheck CMD-SHELL form produces [sh, -c, <shell string>]", () => {
    const ir = build({
      services: {
        postgres: {
          image: "postgres:16",
          healthcheck: { test: ["CMD-SHELL", "pg_isready -U postgres"] },
        },
      },
    });
    expect(ir.services[0].healthCheck?.command).toEqual(["sh", "-c", "pg_isready -U postgres"]);
  });

  it("rule 10: sanitizes service names and de-duplicates collisions", () => {
    const ir = build({
      services: {
        "My Service": { image: "a:latest" },
        my_service: { image: "b:latest" },
        "my_service!!": { image: "c:latest" },
      },
    });
    expect(ir.services.map((s) => s.name)).toEqual(["my-service", "my-service-2", "my-service-3"]);
  });

  it("rule 11: prefers compose command/entrypoint over the matched Dockerfile's CMD/ENTRYPOINT", () => {
    const dockerfiles = new Map<string, DockerfileMetadata>([
      ["web/Dockerfile", { expose: [], env: {}, cmd: ["node", "from-dockerfile.js"], entrypoint: ["docker-entrypoint.sh"] }],
    ]);
    const ir = build(
      {
        services: {
          web: { build: { context: "./web" }, command: ["node", "from-compose.js"] },
        },
      },
      dockerfiles,
    );
    expect(ir.services[0].args).toEqual(["node", "from-compose.js"]);
    // entrypoint not overridden by compose -> falls back to the Dockerfile's
    expect(ir.services[0].command).toEqual(["docker-entrypoint.sh"]);
  });

  it("rule 11: falls back to the Dockerfile's CMD/ENTRYPOINT when compose doesn't override", () => {
    const dockerfiles = new Map<string, DockerfileMetadata>([
      ["web/Dockerfile", { expose: [], env: {}, cmd: ["node", "server.js"] }],
    ]);
    const ir = build(
      {
        services: { web: { build: { context: "./web" } } },
      },
      dockerfiles,
    );
    expect(ir.services[0].args).toEqual(["node", "server.js"]);
  });

  it("rule 12: throws when service count exceeds MAX_SERVICES", () => {
    const services: ComposeFile["services"] = {};
    for (let i = 0; i < MAX_SERVICES + 1; i++) {
      services[`svc${i}`] = { image: "a:latest" };
    }
    expect(() => build({ services })).toThrow(/exceeds the maximum/);
  });

  it("does not throw at exactly MAX_SERVICES", () => {
    const services: ComposeFile["services"] = {};
    for (let i = 0; i < MAX_SERVICES; i++) {
      services[`svc${i}`] = { image: "a:latest" };
    }
    expect(() => build({ services })).not.toThrow();
  });

  it("defaults replicas to 1 and honors deploy.replicas when present", () => {
    const ir = build({
      services: {
        a: { image: "a:latest" },
        b: { image: "b:latest", deploy: { replicas: 3 } },
      },
    });
    expect(ir.services[0].replicas).toBe(1);
    expect(ir.services[1].replicas).toBe(3);
  });
});
