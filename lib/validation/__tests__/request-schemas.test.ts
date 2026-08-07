import { describe, expect, it } from "vitest";
import { publishRequestSchema } from "../request-schemas";

function baseInput(chartName: string) {
  return {
    composeYaml: "services:\n  web:\n    image: nginx\n",
    dockerfiles: [],
    options: { chartName, chartVersion: "0.1.0", appVersion: "1.0.0" },
    valuesYamlOverride: null,
    githubToken: "ghp_faketokenfortest",
  };
}

describe("publishRequestSchema — OCI-safe chart name", () => {
  it.each(["my-app", "myapp", "my.app", "my_app", "my__app", "app123", "a1-b2-c3"])(
    "accepts a valid OCI-safe name: %s",
    (name) => {
      const result = publishRequestSchema.safeParse(baseInput(name));
      expect(result.success).toBe(true);
    }
  );

  it.each([
    "My-App", // uppercase
    "my app", // space
    "-my-app", // leading hyphen
    "my-app-", // trailing hyphen
    "my/app", // slash
    "my@app", // invalid symbol
    "", // empty (also caught by min(1), but should still fail here)
  ])("rejects an OCI-unsafe name: %j", (name) => {
    const result = publishRequestSchema.safeParse(baseInput(name));
    expect(result.success).toBe(false);
  });

  it("reports the OCI-safety issue on the chartName path with a helpful message", () => {
    const result = publishRequestSchema.safeParse(baseInput("My App"));
    expect(result.success).toBe(false);
    if (!result.success) {
      const issue = result.error.issues.find((i) => i.path.join(".") === "options.chartName");
      expect(issue).toBeDefined();
      expect(issue?.message).toMatch(/GHCR/);
    }
  });
});

describe("publishRequestSchema — githubToken", () => {
  it("rejects a missing token", () => {
    const input = baseInput("my-app") as Record<string, unknown>;
    delete input.githubToken;
    const result = publishRequestSchema.safeParse(input);
    expect(result.success).toBe(false);
  });

  it("rejects an empty token", () => {
    const result = publishRequestSchema.safeParse({ ...baseInput("my-app"), githubToken: "" });
    expect(result.success).toBe(false);
  });

  it("accepts a well-formed request", () => {
    const result = publishRequestSchema.safeParse(baseInput("my-app"));
    expect(result.success).toBe(true);
  });
});
