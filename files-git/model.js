// What git says about a folder, and what the panel makes of it, on plain text and lists.
// No imports from "herdr" here: test/ runs this file with node.
//
// Every path is relative to the folder the panel shows, with "/" between its parts, so the ways
// systems write the same folder (C:\ or C:/, a link or its target) never have to be compared.

export const join = (dir, path) => (dir ? `${dir}/${path}` : path);
export const parentOf = (path) => path.slice(0, Math.max(0, path.lastIndexOf("/")));
export const nameOf = (path) => path.slice(path.lastIndexOf("/") + 1);
export const isMarkdown = (path) => /\.(md|markdown|mdown|mkd)$/i.test(path);

// ---- Git's answers ----------------------------------------------------------------------------

function letterOf(xy) {
  if (xy.includes("D")) return "D";
  return xy.includes("A") ? "A" : "M";
}

// `git status --porcelain=v2 --branch -z --no-renames --untracked-files=all -- .`, run in `dir`.
// `prefix` is where `dir` is in its repository ("" at the top, else "a/b/"): git's paths start at
// the top. Repositories inside this one that it doesn't track come back in `nested`.
export function parseStatus(text, dir = "", prefix = "") {
  const repo = { dir, prefix, branch: null, ahead: 0, behind: 0, initial: false, files: [], nested: [] };
  const add = (full, letter, fresh) => {
    if (!full.startsWith(prefix)) return;
    const local = full.slice(prefix.length);
    if (local.endsWith("/")) {
      if (local.length > 1) repo.nested.push(join(dir, local.slice(0, -1)));
    } else if (local) repo.files.push({ path: join(dir, local), local, letter, fresh, add: 0, del: 0 });
  };
  // The path is what follows a fixed number of fields; it may hold spaces itself.
  const after = (line, fields) => line.split(" ").slice(fields).join(" ");
  for (const line of text.split("\0")) {
    if (line.startsWith("# branch.head ")) repo.branch = line.slice(14);
    else if (line === "# branch.oid (initial)") repo.initial = true;
    else if (line.startsWith("# branch.ab ")) {
      const [, ahead, behind] = /\+(\d+) -(\d+)/.exec(line) ?? [];
      repo.ahead = Number(ahead ?? 0);
      repo.behind = Number(behind ?? 0);
    } else if (line.startsWith("1 ")) add(after(line, 8), letterOf(line.slice(2, 4)), false);
    else if (line.startsWith("u ")) add(after(line, 10), "U", false);
    else if (line.startsWith("? ")) add(line.slice(2), "A", true);
  }
  return repo;
}

// Puts the line counts of `git diff --numstat -z` on the repository's files.
export function addCounts(repo, text) {
  const files = new Map(repo.files.map((f) => [repo.prefix + f.local, f]));
  for (const entry of text.split("\0")) {
    const [add, del, ...path] = entry.split("\t");
    const file = path.length && files.get(path.join("\t"));
    if (file) Object.assign(file, { add: Number(add) || 0, del: Number(del) || 0 });
  }
}

// ---- What the tree shows ------------------------------------------------------------------------

const WEIGHT = { A: 1, M: 2, D: 3, U: 4 };

// `marks`: each changed file by its path. `folders`: for each folder above one, how many are in
// it, and the letter that stands for them: a conflict wins, and new shows only if all are new.
export function summarize(repos) {
  const marks = new Map(), folders = new Map();
  for (const repo of repos) {
    for (const file of repo.files) {
      marks.set(file.path, { ...file, repo });
      for (let dir = parentOf(file.path); dir; dir = parentOf(dir)) {
        const now = folders.get(dir) ?? { count: 0, letter: null };
        const letter = file.letter === "D" ? "M" : file.letter;
        folders.set(dir, { count: now.count + 1, letter: WEIGHT[letter] > (WEIGHT[now.letter] ?? 0) ? letter : now.letter });
      }
    }
  }
  return { marks, folders };
}

const byName = (a, b) => Number(b.dir) - Number(a.dir) || a.name.localeCompare(b.name);

// A folder's entries with the deleted files that were in it, and the folders deleted with them.
export function withDeleted(entries, prefix, marks) {
  const names = new Set(entries.map((e) => e.name)), start = prefix ? `${prefix}/` : "";
  const gone = new Map();
  for (const mark of marks.values()) {
    if (mark.letter !== "D" || !mark.path.startsWith(start)) continue;
    const [name, ...rest] = mark.path.slice(start.length).split("/");
    if (!names.has(name)) gone.set(name, { name, dir: rest.length > 0, gone: true });
  }
  return gone.size ? [...entries, ...gone.values()].sort(byName) : entries;
}

export const sorted = (entries) => [...entries].sort(byName);

// ---- A file -------------------------------------------------------------------------------------

// The ways to look at a file, the one it opens in first.
export function modesOf({ path, mark, text }, preferSource = false) {
  const views = [];
  if (mark?.letter !== "D" || text !== null) views.push("source");
  if (text !== null && isMarkdown(path)) preferSource ? views.push("formatted") : views.unshift("formatted");
  if (mark) views.push("changes");
  return views;
}

// Settings at the top of a Markdown file ("---" lines) would be drawn as a heading: show them as code.
export function forReading(text) {
  const clean = text.replace(/^\uFEFF/, "");
  const top = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(clean);
  if (!top || !/^[\w-]+[ \t]*:/m.test(top[1]) || top[1].includes("```")) return clean;
  return `\`\`\`yaml\n${top[1]}\n\`\`\`\n\n${clean.slice(top[0].length)}`;
}

// Where a link in the file at `from` goes: { url } for the browser, { path } in the folder shown,
// or null (a place in the same file, a file outside the folder, or an address of another kind).
export function linkTarget(from, link) {
  if (/^https?:/i.test(link)) return { url: link };
  if (/^[a-z][a-z0-9+.-]*:/i.test(link) || link.startsWith("//")) return null;
  let path = link.replace(/[?#].*$/, "");
  try { path = decodeURIComponent(path); } catch { /* a stray % is part of the name */ }
  if (!path) return null;
  const parts = path.startsWith("/") ? [] : parentOf(from).split("/").filter(Boolean);
  for (const part of path.split("/")) {
    if (part === "..") {
      if (!parts.length) return null;
      parts.pop();
    } else if (part && part !== ".") parts.push(part);
  }
  return parts.length ? { path: parts.join("/") } : null;
}

// ---- Diffs --------------------------------------------------------------------------------------

const MAX_LINES = 1500, MAX_COLUMNS = 4000;
// Text draws a tab as nothing: pad each to the next 4-column stop.
const untab = (text) => text.replace(/[^\t]*\t/g, (s) => s.slice(0, -1).padEnd((s.length - 1) - ((s.length - 1) % 4) + 4));
const short = (text) => untab(text.length > MAX_COLUMNS ? `${text.slice(0, MAX_COLUMNS)}… (line truncated)` : text) || " ";

// The lines of `git diff` for one file, each with its kind and its number in the file.
export function diffRows(text) {
  const lines = text.replace(/\n$/, "").split("\n"), first = lines.findIndex((l) => l.startsWith("@@"));
  if (first < 0) return [{ kind: "", text: /^Binary files /m.test(text) ? "Binary file changed" : "No text changes" }];
  let old = 0, next = 0;
  const rows = lines.slice(first, first + MAX_LINES).map((line) => {
    const at = /^@@+ -(\d+)(?:,\d+)? .*?\+(\d+)/.exec(line);
    if (at) {
      old = Number(at[1]);
      next = Number(at[2]);
      return { kind: "@", text: line };
    }
    const kind = line[0], rest = short(line.slice(1).replace(/\r$/, ""));
    if (kind === "-") return { kind, number: old++, text: rest };
    if (kind === "+") return { kind, number: next++, text: rest };
    if (kind === " ") {
      old++;
      return { kind, number: next++, text: rest };
    }
    return { kind: "", text: line };
  });
  if (lines.length - first > MAX_LINES) rows.push({ kind: "", text: `… the first ${MAX_LINES} lines are shown` });
  return rows;
}

// A new file is all additions.
export function newRows(text) {
  if (!text) return [{ kind: "", text: "New, and empty" }];
  const lines = text.replace(/\n$/, "").split("\n");
  const rows = lines.slice(0, MAX_LINES).map((line, i) => ({ kind: "+", number: i + 1, text: short(line.replace(/\r$/, "")) }));
  if (lines.length > MAX_LINES) rows.push({ kind: "", text: `… the first ${MAX_LINES} lines are shown` });
  return rows;
}
