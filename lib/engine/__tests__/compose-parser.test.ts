import { describe, expect, it } from "vitest";
import { parseCompose } from "../compose-parser";

describe("parseCompose", () => {
  it("parses a minimal valid compose file", () => {
    const { compose, warnings } = parseCompose(`
services:
  web:
    image: nginx:latest
`);
    expect(compose.services.web.image).toBe("nginx:latest");
    expect(warnings).toEqual([]);
  });

  it("parses top-level volumes", () => {
    const { compose } = parseCompose(`
services:
  db:
    image: postgres:16
volumes:
  pgdata: {}
`);
    expect(compose.volumes).toEqual({ pgdata: {} });
  });

  it("throws a descriptive error on malformed YAML", () => {
    expect(() =>
      parseCompose(`
services:
  web:
    image: [nginx
`),
    ).toThrow(/Failed to parse docker-compose YAML/);
  });

  it("throws when the `services` key is missing", () => {
    expect(() =>
      parseCompose(`
volumes:
  pgdata: {}
`),
    ).toThrow(/missing a top-level `services:` key/);
  });

  it("throws when the document is empty", () => {
    expect(() => parseCompose("")).toThrow(/empty/);
  });

  it("throws when the top level is not a mapping", () => {
    expect(() => parseCompose("- a\n- b\n")).toThrow(/mapping/);
  });

  it("throws when `services` is not a mapping", () => {
    expect(() =>
      parseCompose(`
services:
  - web
  - api
`),
    ).toThrow(/mapping of service name/);
  });

  it("throws when an individual service is not a mapping", () => {
    expect(() =>
      parseCompose(`
services:
  web: nginx:latest
`),
    ).toThrow(/Service `web` must be a mapping/);
  });
});
