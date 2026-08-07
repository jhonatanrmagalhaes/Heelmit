import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { parse as parseYaml } from "yaml";
import { convertComposeToChart } from "../index";

const FIXTURES_DIR = path.join(__dirname, "fixtures");

function loadFixtureInput() {
  const composeYaml = fs.readFileSync(path.join(FIXTURES_DIR, "multi-service-compose.yml"), "utf-8");
  const dockerfiles = [
    { path: "web/Dockerfile", content: fs.readFileSync(path.join(FIXTURES_DIR, "web", "Dockerfile"), "utf-8") },
    { path: "api/Dockerfile", content: fs.readFileSync(path.join(FIXTURES_DIR, "api", "Dockerfile"), "utf-8") },
  ];
  return { composeYaml, dockerfiles };
}

describe("convertComposeToChart (end to end, pure — no helm invocation)", () => {
  it("produces an IR with all 4 services, correctly sanitized/named", () => {
    const { composeYaml, dockerfiles } = loadFixtureInput();
    const { ir } = convertComposeToChart({ composeYaml, dockerfiles });

    expect(ir.services).toHaveLength(4);
    expect(ir.services.map((s) => s.name)).toEqual(["web", "api", "postgres", "redis"]);
    expect(ir.services.map((s) => s.originalName)).toEqual(["web", "api", "postgres", "redis"]);
  });

  it("gives web and api a CHANGE_ME placeholder image (build-context services)", () => {
    const { composeYaml, dockerfiles } = loadFixtureInput();
    const { ir } = convertComposeToChart({ composeYaml, dockerfiles });

    const web = ir.services.find((s) => s.name === "web")!;
    const api = ir.services.find((s) => s.name === "api")!;
    expect(web.image).toEqual({ repository: "CHANGE_ME/web", tag: "latest" });
    expect(api.image).toEqual({ repository: "CHANGE_ME/api", tag: "latest" });
  });

  it("gives postgres and redis their literal images", () => {
    const { composeYaml, dockerfiles } = loadFixtureInput();
    const { ir } = convertComposeToChart({ composeYaml, dockerfiles });

    const postgres = ir.services.find((s) => s.name === "postgres")!;
    const redis = ir.services.find((s) => s.name === "redis")!;
    expect(postgres.image).toEqual({ repository: "postgres", tag: "16" });
    expect(redis.image).toEqual({ repository: "redis", tag: "7" });
  });

  it("resolves web's API_URL from its ${VAR:-default} form with no warning", () => {
    const { composeYaml, dockerfiles } = loadFixtureInput();
    const { ir } = convertComposeToChart({ composeYaml, dockerfiles });
    const web = ir.services.find((s) => s.name === "web")!;
    expect(web.env.find((e) => e.name === "API_URL")?.value).toBe("http://api:4000");
  });

  it("routes DB_PASSWORD and POSTGRES_PASSWORD into envSecret", () => {
    const { composeYaml, dockerfiles } = loadFixtureInput();
    const { ir } = convertComposeToChart({ composeYaml, dockerfiles });

    const api = ir.services.find((s) => s.name === "api")!;
    const postgres = ir.services.find((s) => s.name === "postgres")!;
    expect(api.envSecret.map((e) => e.name)).toContain("DB_PASSWORD");
    expect(postgres.envSecret.map((e) => e.name)).toContain("POSTGRES_PASSWORD");
    expect(postgres.envSecret.find((e) => e.name === "POSTGRES_PASSWORD")?.value).toBe("supersecret");
  });

  it("converts api's resource limits and healthcheck", () => {
    const { composeYaml, dockerfiles } = loadFixtureInput();
    const { ir } = convertComposeToChart({ composeYaml, dockerfiles });
    const api = ir.services.find((s) => s.name === "api")!;
    expect(api.resources).toEqual({ limits: { cpu: "500m", memory: "512Mi" } });
    expect(api.healthCheck?.command).toEqual(["curl", "-f", "http://localhost:4000/health"]);
    expect(api.healthCheck?.periodSeconds).toBe(10);
  });

  it("maps postgres/redis named volumes to PVCs tracked in sharedVolumes", () => {
    const { composeYaml, dockerfiles } = loadFixtureInput();
    const { ir } = convertComposeToChart({ composeYaml, dockerfiles });
    expect(ir.sharedVolumes).toEqual({
      pgdata: { size: "1Gi" },
      redisdata: { size: "1Gi" },
    });
    const postgres = ir.services.find((s) => s.name === "postgres")!;
    expect(postgres.volumes[0].kind).toBe("pvc");
  });

  it("maps api's bind mount to an emptyDir", () => {
    const { composeYaml, dockerfiles } = loadFixtureInput();
    const { ir } = convertComposeToChart({ composeYaml, dockerfiles });
    const api = ir.services.find((s) => s.name === "api")!;
    expect(api.volumes[0].kind).toBe("emptyDir");
  });

  it("uses redis's compose command override", () => {
    const { composeYaml, dockerfiles } = loadFixtureInput();
    const { ir } = convertComposeToChart({ composeYaml, dockerfiles });
    const redis = ir.services.find((s) => s.name === "redis")!;
    expect(redis.args).toEqual(["redis-server", "--appendonly", "yes"]);
  });

  it("emits the expected warning set", () => {
    const { composeYaml, dockerfiles } = loadFixtureInput();
    const { warnings } = convertComposeToChart({ composeYaml, dockerfiles });

    const byCode = (code: string) => warnings.filter((w) => w.code === code);

    expect(byCode("UNRESOLVED_VARIABLE")).toHaveLength(1);
    expect(byCode("UNRESOLVED_VARIABLE")[0].serviceName).toBe("api");

    expect(byCode("DEPENDS_ON_NOT_ENFORCED")).toHaveLength(3);

    expect(byCode("BIND_MOUNT_UNSUPPORTED")).toHaveLength(1);
    expect(byCode("BIND_MOUNT_UNSUPPORTED")[0].serviceName).toBe("api");

    expect(byCode("IMAGE_PLACEHOLDER")).toHaveLength(2);
    expect(byCode("IMAGE_PLACEHOLDER").map((w) => w.serviceName).sort()).toEqual(["api", "web"]);

    // secret-bearing services: api (DB_PASSWORD) and postgres (POSTGRES_PASSWORD)
    expect(byCode("SECRET_IN_VALUES")).toHaveLength(2);
  });

  it("produces a chart file map with all expected files", () => {
    const { composeYaml, dockerfiles } = loadFixtureInput();
    const { chart } = convertComposeToChart({ composeYaml, dockerfiles });

    expect(Object.keys(chart).sort()).toEqual(
      [
        "Chart.yaml",
        "values.yaml",
        "templates/_helpers.tpl",
        "templates/deployment.yaml",
        "templates/service.yaml",
        "templates/secret.yaml",
        "templates/pvc.yaml",
        "templates/hpa.yaml",
        "templates/ingress.yaml",
        "templates/NOTES.txt",
      ].sort(),
    );
  });

  it("honors chart name/version/appVersion options and defaults", () => {
    const { composeYaml, dockerfiles } = loadFixtureInput();
    const withDefaults = convertComposeToChart({ composeYaml, dockerfiles });
    expect(withDefaults.ir.chartName).toBe("my-app");

    const withOptions = convertComposeToChart({
      composeYaml,
      dockerfiles,
      options: { chartName: "acme-stack", chartVersion: "2.3.4", appVersion: "9.9.9" },
    });
    expect(withOptions.ir.chartName).toBe("acme-stack");
    const parsedChartYaml = parseYaml(withOptions.chart["Chart.yaml"]) as Record<string, unknown>;
    expect(parsedChartYaml.name).toBe("acme-stack");
    expect(parsedChartYaml.version).toBe("2.3.4");
    expect(parsedChartYaml.appVersion).toBe("9.9.9");
  });
});

describe("unquoted YAML scalars in compose values (regression: 'value.replace is not a function')", () => {
  it("does not crash on an unquoted numeric env value and converts it to a string", () => {
    const composeYaml = `
services:
  api:
    image: node:20
    ports:
      - "4000:4000"
    environment:
      PORT: 3000
      DEBUG: true
`;
    const { ir } = convertComposeToChart({ composeYaml, dockerfiles: [] });
    const api = ir.services.find((s) => s.name === "api")!;
    expect(api.env.find((e) => e.name === "PORT")?.value).toBe("3000");
    expect(api.env.find((e) => e.name === "DEBUG")?.value).toBe("true");
  });

  it("does not crash on an unquoted numeric image value", () => {
    const composeYaml = `
services:
  weird:
    image: 123
`;
    expect(() => convertComposeToChart({ composeYaml, dockerfiles: [] })).not.toThrow();
  });

  it("does not crash on an unquoted bare-number memory limit", () => {
    const composeYaml = `
services:
  api:
    image: node:20
    deploy:
      resources:
        limits:
          memory: 512
`;
    const { ir } = convertComposeToChart({ composeYaml, dockerfiles: [] });
    const api = ir.services.find((s) => s.name === "api")!;
    expect(api.resources?.limits?.memory).toBe("512");
  });
});
