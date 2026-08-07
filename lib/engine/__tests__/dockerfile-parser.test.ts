import { describe, expect, it } from "vitest";
import { parseDockerfile } from "../dockerfile-parser";

describe("parseDockerfile", () => {
  it("parses EXPOSE with multiple ports and a protocol suffix", () => {
    const meta = parseDockerfile(`
FROM node:20
EXPOSE 3000
EXPOSE 8080/tcp 53/udp
`);
    expect(meta.expose).toEqual([3000, 8080, 53]);
  });

  it("parses ENV in KEY=VALUE form, including multiple pairs on one line", () => {
    const meta = parseDockerfile(`
FROM node:20
ENV NODE_ENV=production PORT=3000
ENV FOO="bar baz"
`);
    expect(meta.env).toEqual({ NODE_ENV: "production", PORT: "3000", FOO: "bar baz" });
  });

  it("parses ENV in legacy KEY VALUE form", () => {
    const meta = parseDockerfile(`
FROM node:20
ENV NODE_ENV production
`);
    expect(meta.env).toEqual({ NODE_ENV: "production" });
  });

  it("parses WORKDIR", () => {
    const meta = parseDockerfile(`
FROM node:20
WORKDIR /usr/src/app
`);
    expect(meta.workdir).toBe("/usr/src/app");
  });

  it("parses CMD in JSON-array (exec) form", () => {
    const meta = parseDockerfile(`
FROM node:20
CMD ["node", "server.js"]
`);
    expect(meta.cmd).toEqual(["node", "server.js"]);
  });

  it("parses CMD in shell form", () => {
    const meta = parseDockerfile(`
FROM node:20
CMD npm start
`);
    expect(meta.cmd).toEqual(["/bin/sh", "-c", "npm start"]);
  });

  it("parses ENTRYPOINT in both forms", () => {
    const exec = parseDockerfile(`FROM node:20\nENTRYPOINT ["node", "index.js"]\n`);
    expect(exec.entrypoint).toEqual(["node", "index.js"]);

    const shell = parseDockerfile(`FROM node:20\nENTRYPOINT node index.js\n`);
    expect(shell.entrypoint).toEqual(["/bin/sh", "-c", "node index.js"]);
  });

  it("parses USER", () => {
    const meta = parseDockerfile(`FROM node:20\nUSER appuser\n`);
    expect(meta.user).toBe("appuser");
  });

  it("ignores unrelated instructions", () => {
    const meta = parseDockerfile(`
FROM node:20
RUN echo hello
COPY . .
LABEL maintainer=me
ARG FOO=bar
VOLUME /data
`);
    expect(meta.expose).toEqual([]);
    expect(meta.env).toEqual({});
    expect(meta.cmd).toBeUndefined();
  });

  it("skips comments and blank lines", () => {
    const meta = parseDockerfile(`
# this is a comment
FROM node:20

# another comment
EXPOSE 3000
`);
    expect(meta.expose).toEqual([3000]);
  });

  it("handles line continuations with backslash", () => {
    const meta = parseDockerfile(`
FROM node:20
ENV NODE_ENV=production \\
    PORT=3000 \\
    DEBUG=false
`);
    expect(meta.env).toEqual({ NODE_ENV: "production", PORT: "3000", DEBUG: "false" });
  });

  it("handles a realistic multi-instruction Dockerfile end to end", () => {
    const meta = parseDockerfile(`
FROM node:20-alpine
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000
EXPOSE 3000
CMD ["node", "server.js"]
`);
    expect(meta).toEqual({
      expose: [3000],
      env: { NODE_ENV: "production", PORT: "3000" },
      workdir: "/app",
      cmd: ["node", "server.js"],
    });
  });
});
