import type { DockerfileMetadata } from "./types";

/**
 * Line-based/regex state machine parser for Dockerfiles. Extracts only the
 * metadata we care about for chart generation: EXPOSE, ENV, WORKDIR, CMD,
 * ENTRYPOINT, USER. All other instructions are ignored. Handles line
 * continuations (`\` at end of line), comments (`#`), and blank lines.
 */
export function parseDockerfile(text: string): DockerfileMetadata {
  const meta: DockerfileMetadata = {
    expose: [],
    env: {},
  };

  const logicalLines = joinContinuations(text);

  for (const rawLine of logicalLines) {
    const line = rawLine.trim();
    if (line.length === 0 || line.startsWith("#")) continue;

    const match = line.match(/^([A-Za-z]+)\s+(.*)$/s);
    if (!match) continue;
    const instruction = match[1].toUpperCase();
    const rest = match[2];

    switch (instruction) {
      case "EXPOSE": {
        for (const token of rest.split(/\s+/)) {
          const portMatch = token.match(/^(\d+)(?:\/(tcp|udp))?$/i);
          if (portMatch) {
            const port = parseInt(portMatch[1], 10);
            if (!Number.isNaN(port) && !meta.expose.includes(port)) {
              meta.expose.push(port);
            }
          }
        }
        break;
      }
      case "ENV": {
        parseEnvInstruction(rest, meta.env);
        break;
      }
      case "WORKDIR": {
        meta.workdir = stripQuotes(rest.trim());
        break;
      }
      case "CMD": {
        meta.cmd = parseExecOrShellForm(rest);
        break;
      }
      case "ENTRYPOINT": {
        meta.entrypoint = parseExecOrShellForm(rest);
        break;
      }
      case "USER": {
        meta.user = stripQuotes(rest.trim());
        break;
      }
      default:
        // ignore other instructions (FROM, RUN, COPY, ADD, VOLUME, LABEL, ARG, ...)
        break;
    }
  }

  return meta;
}

/**
 * Join `\`-continued lines into single logical lines, and split the
 * Dockerfile text into an array of those logical lines. A continuation
 * backslash must be the last character on the line (ignoring trailing
 * whitespace).
 */
function joinContinuations(text: string): string[] {
  const rawLines = text.split(/\r\n|\r|\n/);
  const logical: string[] = [];
  let buffer: string | null = null;

  for (const line of rawLines) {
    const trimmedEnd = line.replace(/\s+$/, "");
    // Don't treat a continuation backslash inside a comment-only line specially,
    // but a comment line itself never continues.
    const isCommentLine = line.trim().startsWith("#");

    if (buffer !== null) {
      // continuing a previous logical line
      buffer += "\n" + line;
      if (trimmedEnd.endsWith("\\") && !isCommentLine) {
        buffer = buffer.replace(/\\\s*$/, "");
        continue;
      } else {
        logical.push(buffer);
        buffer = null;
        continue;
      }
    }

    if (!isCommentLine && trimmedEnd.endsWith("\\")) {
      buffer = trimmedEnd.replace(/\\\s*$/, "");
      continue;
    }

    logical.push(line);
  }

  if (buffer !== null) logical.push(buffer);
  return logical;
}

function stripQuotes(s: string): string {
  const trimmed = s.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'") && trimmed.length >= 2)
  ) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

/**
 * Parse `ENV` instruction body, supporting both forms:
 *   ENV KEY=VALUE [KEY2=VALUE2 ...]
 *   ENV KEY VALUE  (legacy single-pair form, rest of line is the value)
 */
function parseEnvInstruction(rest: string, out: Record<string, string>): void {
  const trimmed = rest.trim();
  if (trimmed.length === 0) return;

  if (trimmed.includes("=")) {
    // KEY=VALUE [KEY2=VALUE2 ...] form. Split on whitespace that is not
    // inside quotes.
    const pairs = tokenizeRespectingQuotes(trimmed);
    for (const pair of pairs) {
      const eqIdx = pair.indexOf("=");
      if (eqIdx === -1) continue;
      const key = pair.slice(0, eqIdx);
      const value = stripQuotes(pair.slice(eqIdx + 1));
      if (key) out[key] = value;
    }
  } else {
    // Legacy form: ENV KEY VALUE (value is the remainder of the line)
    const spaceIdx = trimmed.search(/\s/);
    if (spaceIdx === -1) {
      // ENV KEY with no value
      out[trimmed] = "";
    } else {
      const key = trimmed.slice(0, spaceIdx);
      const value = stripQuotes(trimmed.slice(spaceIdx + 1).trim());
      out[key] = value;
    }
  }
}

/** Split a string on whitespace, respecting single/double-quoted spans. */
function tokenizeRespectingQuotes(s: string): string[] {
  const tokens: string[] = [];
  let current = "";
  let quoteChar: string | null = null;

  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (quoteChar) {
      current += ch;
      if (ch === quoteChar) quoteChar = null;
    } else if (ch === '"' || ch === "'") {
      quoteChar = ch;
      current += ch;
    } else if (/\s/.test(ch)) {
      if (current.length > 0) {
        tokens.push(current);
        current = "";
      }
    } else {
      current += ch;
    }
  }
  if (current.length > 0) tokens.push(current);
  return tokens;
}

/**
 * Parse the body of a CMD/ENTRYPOINT instruction, handling both JSON-array
 * (exec) form and shell form. Shell form is wrapped as `["/bin/sh", "-c", "<cmd>"]`
 * to match how Docker actually executes it.
 */
function parseExecOrShellForm(rest: string): string[] {
  const trimmed = rest.trim();
  if (trimmed.startsWith("[")) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        return parsed.map((v) => String(v));
      }
    } catch {
      // fall through to shell-form handling if JSON parsing fails
    }
  }
  return ["/bin/sh", "-c", trimmed];
}
