import { describe, expect, it } from "vitest";
import { parse as parseYaml } from "yaml";
import { generateChart } from "../chart-generator";
import type { ChartIR, ChartOptions } from "../types";
import { HELPERS_TPL } from "../templates/helpers-tpl";
import { DEPLOYMENT_TEMPLATE } from "../templates/deployment";
import { SERVICE_TEMPLATE } from "../templates/service";
import { SECRET_TEMPLATE } from "../templates/secret";
import { PVC_TEMPLATE } from "../templates/pvc";
import { HPA_TEMPLATE } from "../templates/hpa";
import { INGRESS_TEMPLATE } from "../templates/ingress";
import { NOTES_TXT } from "../templates/notes-txt";

function smallIr(): ChartIR {
  return {
    chartName: "test-app",
    services: [
      {
        name: "web",
        originalName: "web",
        image: { repository: "CHANGE_ME/web", tag: "latest" },
        containerPorts: [{ name: "port-3000", containerPort: 3000, protocol: "TCP" }],
        env: [{ name: "NODE_ENV", value: "production" }],
        envSecret: [{ name: "DB_PASSWORD", value: "hunter2" }],
        volumes: [{ name: "pgdata", mountPath: "/data", kind: "pvc", size: "1Gi" }],
        replicas: 2,
        resources: { limits: { cpu: "500m", memory: "512Mi" } },
        healthCheck: { command: ["curl", "-f", "http://localhost:3000"], periodSeconds: 10 },
      },
    ],
    sharedVolumes: { pgdata: { size: "1Gi" } },
    warnings: [],
  };
}

const options: ChartOptions = {
  chartName: "test-app",
  chartVersion: "0.1.0",
  appVersion: "1.0.0",
  description: "A test chart",
};

describe("generateChart", () => {
  it("produces the exact static template files, unmodified (drift guard)", () => {
    const chart = generateChart(smallIr(), options);
    expect(chart["templates/_helpers.tpl"]).toBe(HELPERS_TPL);
    expect(chart["templates/deployment.yaml"]).toBe(DEPLOYMENT_TEMPLATE);
    expect(chart["templates/service.yaml"]).toBe(SERVICE_TEMPLATE);
    expect(chart["templates/secret.yaml"]).toBe(SECRET_TEMPLATE);
    expect(chart["templates/pvc.yaml"]).toBe(PVC_TEMPLATE);
    expect(chart["templates/hpa.yaml"]).toBe(HPA_TEMPLATE);
    expect(chart["templates/ingress.yaml"]).toBe(INGRESS_TEMPLATE);
    expect(chart["templates/NOTES.txt"]).toBe(NOTES_TXT);
  });

  it("includes the static go-template range markers verbatim (content sanity check)", () => {
    const chart = generateChart(smallIr(), options);
    expect(chart["templates/deployment.yaml"]).toContain("{{- range $name, $svc := .Values.services }}");
    expect(chart["templates/deployment.yaml"]).toContain("kind: Deployment");
    expect(chart["templates/service.yaml"]).toContain("kind: Service");
    expect(chart["templates/secret.yaml"]).toContain("{{- if $svc.envSecret }}");
    expect(chart["templates/pvc.yaml"]).toContain(".Values.persistence");
    expect(chart["templates/hpa.yaml"]).toContain("{{- if $svc.autoscaling.enabled }}");
    expect(chart["templates/ingress.yaml"]).toContain("{{- if $svc.ingress.enabled }}");
    expect(chart["templates/NOTES.txt"]).toContain(".Values.services.<name>");
  });

  it("produces a values.yaml that round-trips through YAML.parse with the expected shape", () => {
    const chart = generateChart(smallIr(), options);
    const parsed = parseYaml(chart["values.yaml"]) as Record<string, unknown>;
    const services = parsed.services as Record<string, unknown>;
    expect(Object.keys(services)).toEqual(["web"]);
    const web = services.web as Record<string, unknown>;
    expect(web.image).toEqual({ repository: "CHANGE_ME/web", tag: "latest", pullPolicy: "IfNotPresent" });
    expect(web.replicas).toBe(2);
    expect(parsed.persistence).toEqual({ pgdata: { size: "1Gi" } });
  });

  it("produces a Chart.yaml that round-trips through YAML.parse with the expected shape", () => {
    const chart = generateChart(smallIr(), options);
    const parsed = parseYaml(chart["Chart.yaml"]) as Record<string, unknown>;
    expect(parsed).toEqual({
      apiVersion: "v2",
      name: "test-app",
      description: "A test chart",
      type: "application",
      version: "0.1.0",
      appVersion: "1.0.0",
    });
  });

  it("falls back to 0.1.0 when chartVersion is not valid SemVer2", () => {
    const chart = generateChart(smallIr(), { ...options, chartVersion: "not-a-version" });
    const parsed = parseYaml(chart["Chart.yaml"]) as Record<string, unknown>;
    expect(parsed.version).toBe("0.1.0");
  });

  it("escapes structurally dangerous user values safely via YAML.stringify (no injection)", () => {
    const ir = smallIr();
    ir.services[0].env = [{ name: "TRICKY", value: 'value: with "quotes"\nand: a newline, colon: here' }];
    const chart = generateChart(ir, options);
    const parsed = parseYaml(chart["values.yaml"]) as Record<string, unknown>;
    const services = parsed.services as Record<string, unknown>;
    const web = services.web as Record<string, unknown>;
    const env = web.env as { name: string; value: string }[];
    expect(env[0].value).toBe('value: with "quotes"\nand: a newline, colon: here');
  });

  it("adds a SECRET_IN_VALUES warning to ir.warnings for services with envSecret", () => {
    const ir = smallIr();
    expect(ir.warnings).toEqual([]);
    generateChart(ir, options);
    const warnings = ir.warnings.filter((w) => w.code === "SECRET_IN_VALUES");
    expect(warnings).toHaveLength(1);
    expect(warnings[0].serviceName).toBe("web");
  });

  it("quotes YAML-1.1-ambiguous string scalars (yes/no/on/off/null/numeric-looking) so Helm's Go YAML 1.1 decoder can't misread them as booleans/null/numbers", () => {
    const ir = smallIr();
    ir.services[0].args = ["redis-server", "--appendonly", "yes"];
    ir.services[0].env = [
      { name: "FLAG_A", value: "no" },
      { name: "FLAG_B", value: "on" },
      { name: "FLAG_C", value: "off" },
      { name: "FLAG_D", value: "null" },
      { name: "FLAG_E", value: "123" },
    ];
    const chart = generateChart(ir, options);

    // Raw text assertion: every ambiguous scalar must appear quoted in the
    // literal values.yaml text, not just survive a JS-side round-trip.
    expect(chart["values.yaml"]).toMatch(/"yes"/);
    expect(chart["values.yaml"]).toMatch(/"no"/);
    expect(chart["values.yaml"]).toMatch(/"on"/);
    expect(chart["values.yaml"]).toMatch(/"off"/);
    expect(chart["values.yaml"]).toMatch(/"null"/);
    expect(chart["values.yaml"]).toMatch(/"123"/);

    // And they still round-trip correctly through YAML.parse as strings.
    const parsed = parseYaml(chart["values.yaml"]) as Record<string, unknown>;
    const web = (parsed.services as Record<string, unknown>).web as Record<string, unknown>;
    expect(web.args).toEqual(["redis-server", "--appendonly", "yes"]);
    const env = web.env as { name: string; value: string }[];
    expect(env.find((e) => e.name === "FLAG_A")?.value).toBe("no");
    expect(env.find((e) => e.name === "FLAG_E")?.value).toBe("123");
  });

  it("does not add a SECRET_IN_VALUES warning for services with no envSecret", () => {
    const ir = smallIr();
    ir.services[0].envSecret = [];
    generateChart(ir, options);
    expect(ir.warnings.filter((w) => w.code === "SECRET_IN_VALUES")).toHaveLength(0);
  });
});
