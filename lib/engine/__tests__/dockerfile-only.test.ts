import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { synthesizeComposeFromDockerfiles, looksLikeDockerfile } from "../dockerfile-only";
import { convertComposeToChart } from "../index";

const FIXTURES_DIR = path.join(__dirname, "fixtures");

function loadFixtureDockerfiles() {
  return [
    { path: "web/Dockerfile", content: fs.readFileSync(path.join(FIXTURES_DIR, "web", "Dockerfile"), "utf-8") },
    { path: "api/Dockerfile", content: fs.readFileSync(path.join(FIXTURES_DIR, "api", "Dockerfile"), "utf-8") },
  ];
}

describe("synthesizeComposeFromDockerfiles", () => {
  it("names services after the Dockerfile's parent directory", () => {
    const compose = synthesizeComposeFromDockerfiles([
      { path: "web/Dockerfile", content: "" },
      { path: "api/Dockerfile", content: "" },
    ]);
    expect(Object.keys(compose.services)).toEqual(["web", "api"]);
    expect(compose.services.web.build).toEqual({ context: "web", dockerfile: "Dockerfile" });
  });

  it("falls back to a distinguishing filename suffix at the root", () => {
    const compose = synthesizeComposeFromDockerfiles([{ path: "Dockerfile.prod", content: "" }]);
    expect(Object.keys(compose.services)).toEqual(["prod"]);
  });

  it("falls back to 'app' for a bare Dockerfile with no distinguishing name", () => {
    const compose = synthesizeComposeFromDockerfiles([{ path: "Dockerfile", content: "" }]);
    expect(Object.keys(compose.services)).toEqual(["app"]);
  });

  it("de-duplicates colliding names", () => {
    const compose = synthesizeComposeFromDockerfiles([
      { path: "Dockerfile", content: "" },
      { path: "Dockerfile", content: "" },
    ]);
    expect(Object.keys(compose.services)).toEqual(["app", "app-2"]);
  });
});

describe("convertComposeToChart with no compose file (Dockerfiles only)", () => {
  it("converts each Dockerfile into its own service", () => {
    const { ir } = convertComposeToChart({ composeYaml: "", dockerfiles: loadFixtureDockerfiles() });
    expect(ir.services.map((s) => s.name).sort()).toEqual(["api", "web"]);
  });

  it("uses each Dockerfile's EXPOSE as the container port", () => {
    const { ir } = convertComposeToChart({ composeYaml: "", dockerfiles: loadFixtureDockerfiles() });
    const web = ir.services.find((s) => s.name === "web")!;
    const api = ir.services.find((s) => s.name === "api")!;
    expect(web.containerPorts).toEqual([{ name: "port-3000", containerPort: 3000, protocol: "TCP" }]);
    expect(api.containerPorts).toEqual([{ name: "port-4000", containerPort: 4000, protocol: "TCP" }]);
  });

  it("still emits an IMAGE_PLACEHOLDER warning per service, same as compose+build-context", () => {
    const { warnings } = convertComposeToChart({ composeYaml: "", dockerfiles: loadFixtureDockerfiles() });
    expect(warnings.filter((w) => w.code === "IMAGE_PLACEHOLDER")).toHaveLength(2);
  });

  it("produces a lint-shaped chart file map", () => {
    const { chart } = convertComposeToChart({ composeYaml: "", dockerfiles: loadFixtureDockerfiles() });
    expect(chart["Chart.yaml"]).toBeTruthy();
    expect(chart["values.yaml"]).toBeTruthy();
  });

  it("throws a clear error when given neither a compose file nor any Dockerfiles", () => {
    expect(() => convertComposeToChart({ composeYaml: "", dockerfiles: [] })).toThrow(
      /Provide a docker-compose\.yml or at least one Dockerfile/
    );
  });
});

describe("EXPOSE-as-port-fallback in compose+Dockerfile mode", () => {
  it("uses the matched Dockerfile's EXPOSE when compose doesn't specify ports", () => {
    const composeYaml = `
services:
  web:
    build:
      context: ./web
`;
    const { ir } = convertComposeToChart({
      composeYaml,
      dockerfiles: [loadFixtureDockerfiles()[0]],
    });
    const web = ir.services.find((s) => s.name === "web")!;
    expect(web.containerPorts).toEqual([{ name: "port-3000", containerPort: 3000, protocol: "TCP" }]);
  });

  it("compose-declared ports still win over EXPOSE when both are present", () => {
    const composeYaml = `
services:
  web:
    build:
      context: ./web
    ports:
      - "8080:8080"
`;
    const { ir } = convertComposeToChart({
      composeYaml,
      dockerfiles: [loadFixtureDockerfiles()[0]],
    });
    const web = ir.services.find((s) => s.name === "web")!;
    expect(web.containerPorts).toEqual([{ name: "port-8080", containerPort: 8080, protocol: "TCP" }]);
  });
});

describe("looksLikeDockerfile", () => {
  it("detects a Dockerfile starting with FROM", () => {
    expect(looksLikeDockerfile("FROM node:20-alpine\nWORKDIR /app\n")).toBe(true);
  });

  it("detects a multi-stage Dockerfile starting with ARG", () => {
    expect(looksLikeDockerfile("ARG NODE_VERSION=20\nFROM node:${NODE_VERSION}\n")).toBe(true);
  });

  it("ignores leading blank lines and comments", () => {
    expect(looksLikeDockerfile("\n# syntax=docker/dockerfile:1\n\nFROM node:20\n")).toBe(true);
  });

  it("does not misdetect docker-compose YAML", () => {
    expect(looksLikeDockerfile("services:\n  web:\n    image: nginx\n")).toBe(false);
  });

  it("does not misdetect arbitrary garbage", () => {
    expect(looksLikeDockerfile("this is not a dockerfile or yaml at all")).toBe(false);
  });
});

describe("pasting Dockerfile content into the compose field", () => {
  it("is auto-detected and converted as a Dockerfile instead of failing to parse", () => {
    const dockerfile = "FROM node:20-alpine\nWORKDIR /app\nEXPOSE 8080\nCMD [\"node\", \"server.js\"]\n";
    const { ir, warnings, chart } = convertComposeToChart({ composeYaml: dockerfile, dockerfiles: [] });

    expect(ir.services).toHaveLength(1);
    expect(ir.services[0].name).toBe("app");
    expect(ir.services[0].containerPorts).toEqual([{ name: "port-8080", containerPort: 8080, protocol: "TCP" }]);
    expect(warnings.map((w) => w.code)).toContain("PASTED_CONTENT_TREATED_AS_DOCKERFILE");
    expect(chart["Chart.yaml"]).toBeTruthy();
  });

  it("combines with separately uploaded Dockerfiles without a path collision", () => {
    const pasted = "FROM node:20-alpine\nEXPOSE 8080\n";
    const { ir } = convertComposeToChart({
      composeYaml: pasted,
      dockerfiles: [{ path: "Dockerfile", content: "FROM node:18\nEXPOSE 9090\n" }],
    });

    expect(ir.services.map((s) => s.name).sort()).toEqual(["app", "pasted"]);
  });

  it("still reports a real parse error for genuinely invalid input", () => {
    expect(() => convertComposeToChart({ composeYaml: "not yaml: [and not a dockerfile", dockerfiles: [] })).toThrow();
  });
});
