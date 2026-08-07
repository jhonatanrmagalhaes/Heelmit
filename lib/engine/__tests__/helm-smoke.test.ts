import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { convertComposeToChart } from "../index";

const FIXTURES_DIR = path.join(__dirname, "fixtures");

function hasHelmBinary(): boolean {
  try {
    execFileSync("helm", ["version"], { stdio: "pipe" });
    return true;
  } catch {
    return false;
  }
}

describe.skipIf(!hasHelmBinary())("helm lint / helm template smoke test", () => {
  let chartDir: string;

  beforeAll(() => {
    const composeYaml = fs.readFileSync(path.join(FIXTURES_DIR, "multi-service-compose.yml"), "utf-8");
    const dockerfiles = [
      { path: "web/Dockerfile", content: fs.readFileSync(path.join(FIXTURES_DIR, "web", "Dockerfile"), "utf-8") },
      { path: "api/Dockerfile", content: fs.readFileSync(path.join(FIXTURES_DIR, "api", "Dockerfile"), "utf-8") },
    ];

    const { chart } = convertComposeToChart({
      composeYaml,
      dockerfiles,
      options: { chartName: "smoke-test-chart", chartVersion: "0.1.0", appVersion: "1.0.0" },
    });

    chartDir = fs.mkdtempSync(path.join(os.tmpdir(), "engine-smoke-"));
    for (const [relPath, content] of Object.entries(chart)) {
      const fullPath = path.join(chartDir, relPath);
      fs.mkdirSync(path.dirname(fullPath), { recursive: true });
      fs.writeFileSync(fullPath, content, "utf-8");
    }
  });

  afterAll(() => {
    if (chartDir) fs.rmSync(chartDir, { recursive: true, force: true });
  });

  it("passes `helm lint`", () => {
    expect(() => execFileSync("helm", ["lint", chartDir], { stdio: "pipe" })).not.toThrow();
  });

  it("passes `helm template` and renders the expected resource counts", () => {
    let output = "";
    expect(() => {
      output = execFileSync("helm", ["template", "test-release", chartDir], { stdio: "pipe" }).toString("utf-8");
    }).not.toThrow();

    const deploymentCount = (output.match(/^kind: Deployment$/gm) ?? []).length;
    const serviceCount = (output.match(/^kind: Service$/gm) ?? []).length;
    const secretCount = (output.match(/^kind: Secret$/gm) ?? []).length;
    const pvcCount = (output.match(/^kind: PersistentVolumeClaim$/gm) ?? []).length;

    expect(deploymentCount).toBe(4);
    expect(serviceCount).toBe(4);
    // api (DB_PASSWORD) and postgres (POSTGRES_PASSWORD) have secret env vars
    expect(secretCount).toBe(2);
    // pgdata and redisdata are named volumes
    expect(pvcCount).toBe(2);
  });
});
