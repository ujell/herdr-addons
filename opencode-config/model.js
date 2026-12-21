// model.js: the OpenCode Config mod's logic — JSONC parsing and writing, path
// helpers, backups. No Herdr calls in here, so node can test it directly:
//
//   node --test test/
//
// The config file is JSONC: JSON with // and /* */ comments and trailing commas.
// parseJsonc returns the value plus a map of leading comments keyed by JSON path,
// so serializeJsonc can put them back. Formatting is normalised to two-space
// JSON; comments survive, exact line layout does not. Timestamped backups of every
// write are the safety net.

const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

export const isWindowsPath = (path) => /^(?:[a-z]:[/\\]|\\\\|\/\/[^/]+\/[^/]+)/i.test(path);

export function joinPath(dir, tail) {
  if (isWindowsPath(dir)) return `${dir.replace(/[/\\]+$/, "")}\\${tail.replaceAll("/", "\\")}`;
  return `${dir.replace(/\/+$/, "")}/${tail}`;
}

// Absolute ancestors in OpenCode's low-to-high discovery order.
export function spaceAncestors(path) {
  if (typeof path !== "string" || path.includes("\0")) return [];
  let root = "/";
  let rest = path;
  const windows = isWindowsPath(path);
  if (windows) {
    const normalized = path.replaceAll("/", "\\");
    const match = /^(?:[a-z]:\\|\\\\[^\\]+\\[^\\]+(?:\\|$))/i.exec(normalized);
    if (!match || /^\\\\[?.]\\/.test(normalized)) return [];
    root = match[0];
    rest = normalized.slice(root.length);
  } else if (!path.startsWith("/")) return [];
  const parts = [];
  for (const part of rest.split(windows ? "\\" : "/")) {
    if (!part || part === ".") continue;
    if (part === "..") parts.pop();
    else parts.push(part);
  }
  const result = [root];
  for (const part of parts) result.push(joinPath(result.at(-1), part));
  return result;
}

// Change selected simple scalar fields and the body without rewriting the rest
// of the frontmatter (which may contain YAML this mod does not understand).
export function updateAgentMarkdown(raw, changes, body) {
  const start = /^\uFEFF?---[ \t]*\r?\n/.exec(raw);
  if (!start) throw new Error("Missing frontmatter.");
  const rest = raw.slice(start[0].length);
  const end = /^---[ \t]*\r?\n/m.exec(rest);
  if (!end) throw new Error("Unterminated frontmatter.");
  let front = rest.slice(0, end.index);
  const newline = raw.includes("\r\n") ? "\r\n" : "\n";
  for (const [field, value] of Object.entries(changes)) {
    if (!["description", "mode", "model"].includes(field)) throw new Error("Unsupported field.");
    const re = new RegExp(`^${field}:[^\\r\\n]*(?:\\r?\\n|$)`, "gm");
    const matches = [...front.matchAll(re)];
    if (matches.length > 1) throw new Error(`Duplicate ${field} field.`);
    if (matches.length) {
      const line = matches[0][0];
      const after = front.slice(matches[0].index + line.length);
      if (/^[ \t]/.test(after) || /:\s*[|>]/.test(line)) throw new Error(`${field} is not a simple scalar.`);
      front = front.slice(0, matches[0].index) + (value ? `${field}: ${JSON.stringify(value)}${newline}` : "") + after;
    } else if (value) {
      if (front && !front.endsWith("\n")) front += newline;
      front += `${field}: ${JSON.stringify(value)}${newline}`;
    }
  }
  const suffix = rest.slice(end.index + end[0].length);
  if (body === undefined) return start[0] + front + end[0] + suffix;
  const nextBody = body;
  const separator = suffix.startsWith("\r\n") ? "\r\n" : suffix.startsWith("\n") ? "\n" : newline;
  return start[0] + front + end[0] + separator + nextBody;
}

// ---------------------------------------------------------------- JSONC parse

// Comment keys are JSON paths. A trailing null marks the end of a container;
// [null, null] holds comments after the root value.
export function parseJsonc(text) {
  let i = 0;
  const comments = new Map();
  let pending = [];

  const lineOf = (at) => text.slice(0, at).split("\n").length;
  const colOf = (at) => at - (text.lastIndexOf("\n", at - 1) + 1) + 1;
  const fail = (msg) => {
    throw new Error(`${msg} (line ${lineOf(i)}, column ${colOf(i)})`);
  };

  // Skips whitespace and collects comments into `pending`.
  function ws() {
    for (;;) {
      while (i < text.length && /\s/.test(text[i])) i++;
      if (text.startsWith("//", i)) {
        const end = text.indexOf("\n", i);
        pending.push(text.slice(i + 2, end === -1 ? text.length : end).trim());
        i = end === -1 ? text.length : end;
        continue;
      }
      if (text.startsWith("/*", i)) {
        const end = text.indexOf("*/", i + 2);
        if (end === -1) fail("unterminated block comment");
        pending.push(text.slice(i + 2, end).trim());
        i = end + 2;
        continue;
      }
      break;
    }
  }

  // Comments seen so far become this node's; the list starts over.
  function take(path) {
    if (pending.length) {
      const key = JSON.stringify(path);
      comments.set(key, [...(comments.has(key) ? [comments.get(key)] : []), ...pending].join("\n"));
      pending = [];
    }
  }

  function parseValue(path) {
    ws();
    take(path);
    if (i >= text.length) fail("unexpected end of file");
    const c = text[i];
    if (c === "{") return parseObject(path);
    if (c === "[") return parseArray(path);
    if (c === '"') return parseString();
    if (text.startsWith("true", i)) return (i += 4), true;
    if (text.startsWith("false", i)) return (i += 5), false;
    if (text.startsWith("null", i)) return (i += 4), null;
    if (c === "-" || (c >= "0" && c <= "9")) return parseNumber();
    fail(`unexpected character ${JSON.stringify(c)}`);
  }

  function parseString() {
    const start = i;
    i++; // opening quote
    for (;;) {
      if (i >= text.length) fail("unterminated string");
      const c = text[i];
      if (c === "\\") {
        i += 2;
        continue;
      }
      if (c === '"') {
        i++;
        break;
      }
      i++;
    }
    try {
      return JSON.parse(text.slice(start, i));
    } catch {
      fail("invalid string literal");
    }
  }

  const NUMBER = /^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?/;
  function parseNumber() {
    const m = NUMBER.exec(text.slice(i));
    if (!m) fail("invalid number");
    i += m[0].length;
    return JSON.parse(m[0]);
  }

  function parseObject(path) {
    i++; // {
    const obj = {};
    for (;;) {
      ws();
      if (text[i] === "}") {
        i++;
        take([...path, null]);
        return obj;
      }
      if (i >= text.length) fail("unterminated object");
      if (text[i] !== '"') fail("object keys must be quoted");
      const key = parseString();
      take([...path, key]);
      ws();
      if (text[i] !== ":") fail(`expected : after key ${JSON.stringify(key)}`);
      i++;
      obj[key] = parseValue([...path, key]);
      ws();
      if (text[i] === ",") {
        i++;
        continue;
      }
      if (text[i] === "}") {
        i++;
        take([...path, null]);
        return obj;
      }
      fail("expected , or }");
    }
  }

  function parseArray(path) {
    i++; // [
    const arr = [];
    for (;;) {
      ws();
      if (text[i] === "]") {
        i++;
        take([...path, null]);
        return arr;
      }
      if (i >= text.length) fail("unterminated array");
      take([...path, arr.length]);
      arr.push(parseValue([...path, arr.length]));
      ws();
      if (text[i] === ",") {
        i++;
        continue;
      }
      if (text[i] === "]") {
        i++;
        take([...path, null]);
        return arr;
      }
      fail("expected , or ]");
    }
  }

  ws();
  const value = parseValue([]);
  ws();
  if (i < text.length) fail("trailing content after the top-level value");
  take([null, null]);
  return { value, comments, dropped: 0 };
}

// ------------------------------------------------------------- JSONC serialize

// value + comments map → text. Comments attach to the path they were parsed
// from: an object key's comment goes on the line above it, an array item's on
// the line above it. Empty containers stay on one line.
export function serializeJsonc(value, comments = new Map(), original = "") {
  // Comment lines for a path, each prefixed with the indent, as a string
  // ending in a newline (or "" when there is none).
  function commentLines(path, indent) {
    const text = comments.get(JSON.stringify(path));
    if (text === undefined) return "";
    const pad = " ".repeat(indent);
    return text.split("\n").map((l) => `${pad}// ${l}`).join("\n") + "\n";
  }

  function ser(v, path, indent) {
    const pad = " ".repeat(indent);
    const tail = commentLines([...path, null], indent + 2);
    if (Array.isArray(v)) {
      if (!v.length && !tail) return "[]";
      const items = v.map((item, k) => {
        const p = [...path, k];
        return `${commentLines(p, indent + 2)}${" ".repeat(indent + 2)}${ser(item, p, indent + 2)}`;
      });
      return `[\n${items.length ? items.join(",\n") + "\n" : ""}${tail}${pad}]`;
    }
    if (isObj(v)) {
      const keys = Object.keys(v);
      if (!keys.length && !tail) return "{}";
      const entries = keys.map((key) => {
        const p = [...path, key];
        return `${commentLines(p, indent + 2)}${" ".repeat(indent + 2)}${JSON.stringify(key)}: ${ser(v[key], p, indent + 2)}`;
      });
      return `{\n${entries.length ? entries.join(",\n") + "\n" : ""}${tail}${pad}}`;
    }
    return JSON.stringify(v);
  }

  const text = commentLines([], 0) + ser(value, [], 0) + "\n" + commentLines([null, null], 0);
  const bom = original.startsWith("\uFEFF") ? "\uFEFF" : "";
  return bom + (original.includes("\r\n") ? text.replaceAll("\n", "\r\n") : text);
}

// ------------------------------------------------------------------- paths

// value[segments[0]][segments[1]]…
export function getPath(value, segments) {
  let at = value;
  for (const seg of segments) {
    if (at === null || at === undefined || typeof at !== "object") return undefined;
    at = at[seg];
  }
  return at;
}

// Sets value at segments, making containers on the way. A container is created
// as an array when the segment through it is numeric, an object otherwise, so
// the shape follows what comes next. Returns the (possibly new) root.
export function setPath(root, segments, v) {
  if (!segments.length) return v;
  let at = root;
  for (let k = 0; k < segments.length - 1; k++) {
    const seg = segments[k];
    const next = segments[k + 1];
    const nextNumeric = typeof next === "number" || /^\d+$/.test(String(next));
    if (at === null || at === undefined || typeof at !== "object") {
      throw new Error(`cannot set through ${JSON.stringify(seg)}: not a container`);
    }
    if (at[seg] === undefined || at[seg] === null || typeof at[seg] !== "object") at[seg] = nextNumeric ? [] : {};
    at = at[seg];
  }
  const last = segments.at(-1);
  if (Array.isArray(at) && typeof last === "number") {
    if (last === at.length) at.push(v);
    else at[last] = v;
  } else {
    at[last] = v;
  }
  return root;
}

// Removes the node at segments. Arrays splice (no holes, so no nulls in the
// serialised JSON); objects delete the key.
export function deletePath(root, segments) {
  if (!segments.length) return undefined;
  let at = root;
  for (const seg of segments.slice(0, -1)) {
    if (at === null || at === undefined || typeof at !== "object") return root;
    at = at[seg];
  }
  const last = segments.at(-1);
  if (Array.isArray(at) && typeof last === "number") at.splice(last, 1);
  else if (at && typeof at === "object") delete at[last];
  return root;
}

// Moves an object key to a new name, keeping its value. The key lands at the end
// of the object's order; JSON objects have no meaningful order to preserve.
export function renameKey(obj, from, to) {
  if (!(from in obj) || from === to) return obj;
  const value = obj[from];
  delete obj[from];
  obj[to] = value;
  return obj;
}

// ------------------------------------------------------------- small helpers

// "1048576" → { value: 1048576 }; "" → { value: undefined } (means "remove");
// anything else that isn't a finite number → { error }.
export function parseNumberText(s) {
  const t = String(s ?? "").trim();
  if (!t) return { value: undefined };
  const n = Number(t);
  if (!Number.isFinite(n)) return { error: "Should be a number." };
  return { value: n };
}

// "text, image" → ["text", "image"]; "" → [].
export function parseListText(s) {
  const t = String(s ?? "").trim();
  if (!t) return { value: [] };
  return { value: t.split(",").map((x) => x.trim()).filter(Boolean) };
}

export function showValue(v) {
  if (v === undefined || v === null) return "";
  return Array.isArray(v) ? v.join(", ") : String(v);
}

// A timestamp for backup file names: "2026-12-18T12-33-00-456Z".
export function stamp(when = new Date()) {
  return when.toISOString().replace(/[:.]/g, "-");
}

// ~/.config/herdr-opencode-backups/<base>.<stamp>
export function backupName(base, when) {
  return `${base}.${stamp(when)}`;
}

// The skeleton a new agent file starts from.
export function agentTemplate(name) {
  return `---
description: What this agent does, in one line.
mode: subagent
---

You are the ${name} agent. Say what it should do here.
`;
}

// Is a provider settings value an opencode variable reference ({env:X}, {file:X})
// or a literal? Used to label the apiKey field and offer the env migration.
export function refKind(value) {
  if (typeof value !== "string") return "literal";
  const m = /^\{(?:(env|file):([^}]+))\}$/.exec(value.trim());
  if (!m) return "literal";
  return m[1];
}

// "ollama_api_v1" → "OLLAMA_API_V1_API_KEY", for the env-reference suggestion.
export function suggestEnvName(providerKey) {
  return `${String(providerKey).replace(/[^A-Za-z0-9]+/g, "_").replace(/^_+|_+$/g, "").toUpperCase()}_API_KEY`;
}
