// agent.js: the OpenCode agent files' YAML frontmatter → editable rows.
//
// An agent file is `---\n<YAML>\n---\n<body>`. The frontmatter is small,
// structured YAML — scalars, lists of scalars, and lists of single-key-or-few-key
// maps (the permissions block) — not general YAML. This module reads that exact
// shape and writes it back in a stable style. The editor never shows raw YAML:
// it shows typed fields (see ui.js).
//
// Parsing is line-based with an indent column per line:
//   - a top-level line `key:` with no value collects the indented block below;
//   - inside a block, `- ...` lines are list items; a `- key: value` item keeps
//     collecting following lines at the same column as `key` as more keys of
//     that item's map;
//   - anything else indented is a continuation of the previous value.

// --------------------------------------------------------------------- split

// text → { ok, error, front, body }. `front` is the raw YAML on ok.
export function splitFrontmatter(text) {
  const src = text.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const m = /^---[ \t]*\n/.exec(src);
  if (!m) return { ok: false, error: "File does not start with a --- frontmatter block." };
  const rest = src.slice(m[0].length);
  const end = /^---[ \t]*\n/m.exec(rest);
  if (!end) return { ok: false, error: "Unterminated frontmatter block (no closing ---)." };
  const front = rest.slice(0, end.index);
  // A single blank line between the closing --- and the body is style, not content.
  const body = rest.slice(end.index + end[0].length).replace(/^\n/, "");
  return { ok: true, front, body };
}

// ------------------------------------------------------------------- helpers

const indentOf = (line) => line.length - line.trimStart().length;

function unquote(s) {
  s = s.trim();
  if ((s.startsWith('"') && s.endsWith('"') && s.length > 1) || (s.startsWith("'") && s.endsWith("'") && s.length > 1)) {
    const inner = s.slice(1, -1);
    return s[0] === '"' ? inner.replace(/\\"/g, '"').replace(/\\\\/g, "\\") : inner.replace(/''/g, "'");
  }
  return s;
}

function isPlainScalar(s) {
  const t = s.trim();
  if (!t) return true;
  if (/^[-+"'*&!%`?,\[\]{}#|>@]/.test(t)) return false;
  if (/^(true|false|null|~|yes|no|on|off)\s*$/i.test(t)) return false;
  if (/^[-?]?\d+(\.\d+)?([eE][-+]?\d+)?$/.test(t)) return false;
  if (/[:#]\s|\s#/.test(t)) return false;
  if (/[\[\]\{\}]/.test(t)) return false;
  return true;
}

// An editable cell: raw holds the logical string value (quotes stripped),
// type says how it was written. scalarType inspects the original text.
const mkItem = (text) => ({ raw: unquote(text), type: scalarType(text) });

function scalarType(s) {
  const t = s.trim();
  if (/^"[\s\S]*"$/.test(t) || /^'[\s\S]*'$/.test(t)) return "string";
  if (/^~$|^null$/i.test(t) || t === "") return "null";
  if (/^(true|false)$/i.test(t)) return "boolean";
  if (/^-?\d+(\.\d+)?$/.test(t)) return "number";
  return "string";
}

function decode(item) {
  const t = item.type ?? "string";
  if (t === "null") return null;
  if (t === "boolean") return /^(true)$/i.test(item.raw);
  if (t === "number") return Number(item.raw);
  return item.raw;
}

// Splits "key: value" (optionally quoted key). Returns null when the line is
// not a key line.
function splitKeyValue(line) {
  const m = /^\s*("?[^\s:"]+"?|[^\s:]+)\s*:(?:\s+(.*))?$/.exec(line);
  if (!m) return null;
  return { key: m[1].trim().replace(/^["']|["']$/g, ""), rest: (m[2] ?? "").trim() };
}

// "[a, b]" → ["a","b"], or null when not an inline flow list.
function inlineList(rest) {
  if (!rest.startsWith("[") || !rest.endsWith("]")) return null;
  const inner = rest.slice(1, -1).trim();
  if (!inner) return [];
  const out = [];
  let depth = 0;
  let quote = 0;
  let cur = "";
  for (const ch of inner) {
    if (quote) {
      cur += ch;
      if (ch === quote) quote = 0;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      cur += ch;
      continue;
    }
    if (ch === "[" || ch === "{") depth++;
    if (ch === "]" || ch === "}") depth--;
    if (ch === "," && depth === 0) {
      out.push(cur);
      cur = "";
      continue;
    }
    cur += ch;
  }
  if (cur.trim()) out.push(cur);
  return out.map((x) => x.trim()).filter(Boolean);
}

// ----------------------------------------------------------- parse frontmatter

// front (raw YAML string) → { ok, error, entries, value }.
// entries: ordered editable view [{ key, kind, items }], kind "scalar" |
// "list" | "map". value: plain-JS reading for comparison.
export function parseFrontmatter(front) {
  const lines = front.split("\n").filter((l) => l.trim() && !/^\s*#/.test(l));
  const errors = [];
  const entries = [];
  const value = {};
  const seen = new Set();

  // Parses the indented block below a `key:` line. blockLines are the raw
  // lines with indent > 0 (relative to the key). Returns an entry.
  function parseBlock(blockLines) {
    const first = blockLines.find((l) => l.trim());
    if (first === undefined) return { key: null, kind: "scalar", items: [{ raw: "", type: "null" }] };
    if (/^\s*-(\s|$)/.test(first)) return parseListBlock(blockLines);
    const kv = splitKeyValue(first);
    if (kv) return parseMapBlock(blockLines);
    // Plain multi-line scalar.
    const text = blockLines.map((l) => l.trim()).join(" ");
    return { key: null, kind: "scalar", items: [mkItem(text)] };
  }

  function parseListBlock(blockLines) {
    const items = [];
    let i = 0;
    while (i < blockLines.length) {
      const line = blockLines[i];
      if (!/^\s*-(\s|$)/.test(line)) {
        // Stray continuation text under a list: append to the last scalar item,
        // or start one.
        const text = line.trim();
        if (items.length && !items.at(-1).map) {
          items.at(-1).raw += " " + text;
          items.at(-1).type = scalarType(items.at(-1).raw);
        } else {
          items.push(mkItem(text));
        }
        i++;
        continue;
      }
      const dashCol = indentOf(line);
      const afterDash = line.slice(dashCol + 1);
      const lead = afterDash.length - afterDash.replace(/^\s+/, "").length;
      const content = afterDash.trimStart();
      const contentCol = dashCol + 1 + lead;
      if (!content.trim()) {
        items.push({ raw: "", type: "null" });
        i++;
        continue;
      }
      const kv = splitKeyValue(content);
      if (kv) {
        // A map item: `- key: value` plus following lines at contentCol.
        const map = {};
        const keys = [{ key: kv.key, item: kv.rest ? mkItem(kv.rest) : null }];
        map[kv.key] = kv.rest ? [mkItem(kv.rest)] : [];
        i++;
        while (i < blockLines.length) {
          const l = blockLines[i];
          if (!l.trim()) {
            i++;
            continue;
          }
          if (/^\s*-(\s|$)/.test(l)) break;
          const col = indentOf(l);
          if (col > contentCol) {
            errors.push(`Unexpected indent (nested value under a list item is not supported): ${l.trim()}`);
            break;
          }
          if (col < contentCol) break;
          const nk = splitKeyValue(l);
          if (!nk) break;
          keys.push({ key: nk.key, item: nk.rest ? mkItem(nk.rest) : null });
          map[nk.key] = nk.rest ? [mkItem(nk.rest)] : [];
          i++;
        }
        items.push({ map: { keys, value: map } });
        continue;
      }
      items.push(mkItem(content));
      i++;
    }
    return { key: null, kind: "list", items };
  }

  function parseMapBlock(blockLines) {
    const rows = [];
    let i = 0;
    while (i < blockLines.length) {
      const line = blockLines[i];
      if (!line.trim()) {
        i++;
        continue;
      }
      const kv = splitKeyValue(line);
      if (!kv) {
        errors.push(`Line not understood: ${line.trim()}`);
        i++;
        continue;
      }
      const col = indentOf(line);
      i++;
      // Collect a deeper-indented block for this key's value.
      const deeper = [];
      while (i < blockLines.length && blockLines[i].trim() && indentOf(blockLines[i]) > col) {
        deeper.push(blockLines[i]);
        i++;
      }
      rows.push({ key: kv.key, rest: kv.rest, deeper });
    }
    const items = rows.map((r) => ({
      raw: r.key,
      value: r.rest ? [mkItem(r.rest)] : parseBlock(r.deeper).items,
    }));
    return { key: null, kind: "map", items };
  }

  // Top level: keys at column 0.
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (indentOf(line) !== 0) {
      errors.push(`Unexpected indent at: ${line.trim()}`);
      i++;
      continue;
    }
    const kv = splitKeyValue(line);
    if (!kv) {
      errors.push(`Line not understood: ${line.trim()}`);
      i++;
      continue;
    }
    if (seen.has(kv.key)) {
      errors.push(`Duplicate key "${kv.key}" — refused rather than guessing which wins.`);
      i++;
      continue;
    }
    seen.add(kv.key);
    i++;
    // Collect the indented block below this key.
    const block = [];
    while (i < lines.length && lines[i].trim() && indentOf(lines[i]) > 0) {
      block.push(lines[i]);
      i++;
    }
    const entry = parseBlock(block);
    entry.key = kv.key;
    if (kv.rest) {
      // Inline value on the key line: override the (empty) block reading.
      if (block.length) errors.push(`Key "${kv.key}" has both an inline value and a block below; the block wins.`);
      const inline = inlineList(kv.rest);
      if (inline) {
        entry.kind = "list";
        entry.items = inline.map(mkItem);
      } else {
        entry.kind = "scalar";
        entry.items = [mkItem(kv.rest)];
      }
    }
    entries.push(entry);
    value[kv.key] = entryValue(entry);
  }

  return { ok: errors.length === 0, error: errors.join("\n"), entries, value };
}

function entryValue(entry) {
  if (entry.kind === "scalar") return decode(entry.items[0]);
  if (entry.kind === "list") {
    return entry.items.map((it) => {
      if (!it.map) return decode(it);
      // Map item: { keys… } with each key's value a list of decoded scalars.
      const obj = {};
      for (const k of it.map.keys) obj[k.key] = (it.map.value[k.key] ?? []).map(decode);
      return obj;
    });
  }
  // map kind: object of key → list of decoded scalars.
  const obj = {};
  for (const it of entry.items) obj[it.raw] = it.value.map(decode);
  return obj;
}

// ------------------------------------------------------------------ serialize

function needsQuote(s) {
  if (s === "") return true;
  if (!isPlainScalar(s)) return true;
  if (/^\s|\s$/.test(s)) return true;
  return false;
}

function quote(s) {
  return `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

function emitScalar(item) {
  const t = item?.type ?? "string";
  const raw = (item?.raw ?? "").trim();
  if (!raw) return "";
  // Typed cells (boolean, number, null) are already in literal YAML form;
  // only strings may need quoting.
  if (t === "string" && needsQuote(raw)) return quote(raw);
  return raw;
}

// entries → YAML text (no --- fences).
export function serializeFrontmatter(entries) {
  const lines = [];
  for (const e of entries) {
    if (e.kind === "scalar") {
      const raw = (e.items[0]?.raw ?? "").trim();
      lines.push(raw ? `${e.key}: ${emitScalar(e.items[0])}` : `${e.key}:`);
    } else if (e.kind === "list") {
      if (!e.items.length) {
        lines.push(`${e.key}: []`);
        continue;
      }
      lines.push(`${e.key}:`);
      for (const item of e.items) {
        if (item.map) {
          const keys = item.map.keys;
          const first = keys[0];
          lines.push(`  - ${first.key}: ${first.item ? emitScalar(first.item) : ""}`.trimEnd());
          for (const k of keys.slice(1)) {
            lines.push(`    ${k.key}: ${k.item ? emitScalar(k.item) : ""}`.trimEnd());
          }
        } else {
          lines.push(`  - ${emitScalar(item)}`.trimEnd());
        }
      }
    } else if (e.kind === "map") {
      if (!e.items.length) {
        lines.push(`${e.key}: {}`);
        continue;
      }
      lines.push(`${e.key}:`);
      for (const it of e.items) {
        lines.push(`  ${it.raw}: ${it.value.length ? `[${it.value.map(emitScalar).join(", ")}]` : ""}`.trimEnd());
      }
    }
  }
  return lines.join("\n") + "\n";
}

// entries + body → the whole file text.
export function serializeAgentFile(entries, body) {
  return `---\n${serializeFrontmatter(entries)}---\n\n${body.replace(/^\n+/, "")}`;
}

// --------------------------------------------------------------- agent name

export function isValidAgentName(s) {
  return /^[a-z0-9][a-z0-9-]*$/.test(String(s ?? ""));
}

export function agentFileName(name) {
  return `${name}.md`;
}

// ------------------------------------------------------------ permissions rows

// The rule shape both places use: a list of {action, resource, effect}. The
// editor works on plain row objects; _item keeps the YAML item behind an agent
// row so edits write through and unknown extra keys survive.
const ROW_KEYS = ["action", "resource", "effect"];

function setMapKey(map, key, text) {
  const item = mkItem(text);
  const at = map.keys.find((x) => x.key === key);
  if (at) at.item = item;
  else map.keys.push({ key, item });
  map.value[key] = [item];
}

// rows (plain {action, resource, effect} objects) → the "permissions" entry in
// entries, created if needed. Existing _item objects are updated in place.
export function setPermissionRows(entries, rows) {
  let entry = entries.find((e) => e.key === "permissions" && e.kind === "list");
  if (!rows.length && !entry) return entry;
  if (!entry) {
    entry = { key: "permissions", kind: "list", items: [] };
    entries.push(entry);
  }
  entry.items = rows.map((row) => {
    let item = row._item && row._item.map ? row._item : null;
    if (!item) {
      item = { map: { keys: [], value: {} } };
      row._item = item;
    }
    for (const k of ROW_KEYS) setMapKey(item.map, k, row[k] ?? "");
    return item;
  });
  return entry;
}

// The "permissions" entry → rows for the editor (or [] when there is none).
export function permissionRows(entries) {
  const entry = entries.find((e) => e.key === "permissions" && e.kind === "list");
  if (!entry) return [];
  return entry.items.map((item) => {
    const row = { action: "", resource: "", effect: "" };
    if (item.map) for (const k of ROW_KEYS) row[k] = item.map.value[k]?.[0]?.raw ?? "";
    else row.action = item.raw ?? "";
    row._item = item;
    return row;
  });
}

// One scalar frontmatter field: set it, or remove the key when the text is
// empty. Returns the entry when there is one.
export function setFrontmatterField(entries, key, text) {
  const t = String(text ?? "").trim();
  const at = entries.findIndex((e) => e.key === key);
  if (!t) {
    if (at !== -1) entries.splice(at, 1);
    return null;
  }
  if (at === -1) {
    entries.push({ key, kind: "scalar", items: [mkItem(t)] });
    return entries.at(-1);
  }
  entries[at].kind = "scalar";
  entries[at].items = [mkItem(t)];
  return entries[at];
}

// The whole frontmatter as a plain value, for dirty checks.
export function frontmatterValue(entries) {
  const value = {};
  for (const e of entries) value[e.key] = entryValue(e);
  return value;
}