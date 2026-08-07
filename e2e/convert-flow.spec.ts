import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";

const FIXTURE_COMPOSE = readFileSync(
  path.join(__dirname, "fixtures", "multi-service-compose.yml"),
  "utf8"
);

/**
 * Sets a Monaco editor's content via a real clipboard paste. Typing a
 * multi-line, already-indented YAML document via keyboard simulation
 * (even a single insertText call) triggers Monaco's auto-indent-on-newline
 * behavior and doubles up indentation, corrupting the YAML; writing
 * directly to the model bypasses the same onChange wiring the app relies
 * on to sync React state. An actual paste is what a real user does and
 * exercises the real event path Monaco/React use for it.
 */
async function pasteIntoMonaco(page: import("@playwright/test").Page, value: string) {
  await page.locator(".monaco-editor").first().click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.evaluate((text) => navigator.clipboard.writeText(text), value);
  await page.keyboard.press("ControlOrMeta+v");
}

test("paste compose -> convert -> inspect result -> download", async ({ page }) => {
  await page.goto("/");

  await page.getByRole("button", { name: "Convert your project" }).click();
  await expect(page.getByRole("heading", { name: "Bring your project" })).toBeVisible();

  await pasteIntoMonaco(page, FIXTURE_COMPOSE);

  await page.getByRole("button", { name: "Convert to Helm chart" }).click();

  // Lint panel is a reliable "conversion finished" signal.
  await expect(page.getByText("Lint results")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("Passed")).toBeVisible();
  await expect(page.getByText("No issues found.")).toBeVisible();

  // Chart source tree should show the real static template files.
  await expect(page.getByRole("button", { name: "Chart.yaml" })).toBeVisible();
  await expect(page.getByRole("button", { name: "values.yaml" })).toBeVisible();

  // Switch to the rendered-output tab and confirm one Deployment/Service
  // per compose service (web, api, postgres, redis = 4 each).
  await page.getByRole("tab", { name: "Rendered output" }).click();
  await expect(page.getByText("Deployment", { exact: true })).toBeVisible();
  await expect(page.getByText("Service", { exact: true })).toBeVisible();

  // 4 Deployment + 4 Service + 2 Secret (api and postgres have sensitive env vars: DB_PASSWORD, POSTGRES_PASSWORD).
  const serviceNamedFiles = page.getByRole("button", { name: /^my-app-(web|api|postgres|redis)\.yaml$/ });
  await expect(serviceNamedFiles).toHaveCount(10);

  // Conversion warnings should be present (bind mount, depends_on, secrets, image placeholders).
  await expect(page.getByText("Conversion warnings")).toBeVisible();
  await expect(page.getByText(/BIND_MOUNT_UNSUPPORTED|no cluster-portable equivalent/i)).toBeVisible();

  // Source .zip download is fully client-side (JSZip) — no backend round trip.
  const [zipDownload] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download source (.zip)" }).click(),
  ]);
  expect(zipDownload.suggestedFilename()).toMatch(/-source\.zip$/);

  // .tgz download round-trips through /api/download -> real `helm package`.
  const [tgzDownload] = await Promise.all([
    page.waitForEvent("download", { timeout: 20_000 }),
    page.getByRole("button", { name: "Download chart (.tgz)" }).click(),
  ]);
  expect(tgzDownload.suggestedFilename()).toMatch(/\.tgz$/);
});
