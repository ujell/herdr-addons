// What Claude Code, OpenCode and git keep on this computer: conversations with their last
// message, and what is uncommitted. Nothing is sent anywhere.
// No imports from "herdr" here: test/ runs this file with node.

const CLAUDE = ".claude"; // in the home folder
const PROMPTS = 1024 * 1024; // how much of Claude's prompt history is read, from its end
const DEEP = 6 * PROMPTS; // the same, once, to go back forever; Herdr takes 8 MiB from a program
const TRANSCRIPT = 64 * 1024; // and of each transcript: its title is written again every turn
const MOST = 40; // Claude's conversations, see newest
const SESSIONS = 200; // OpenCode's, before the same choice
const FRESH = 10 * 60000; // a conversation this young may still get its title

const isWindowsPath = (path) => /^(?:[a-z]:[/\\]|\\\\)/i.test(path);

// The same folder, however it's written. Windows ignores case and takes both slashes.
export function folderKey(path) {
  const text = String(path ?? "");
  if (isWindowsPath(text)) return text.replace(/\//g, "\\").replace(/\\+$/, "").toLowerCase();
  return text.replace(/\/+$/, "") || (text ? "/" : "");
}

function* jsonLines(text) {
  for (const line of text.split("\n")) {
    if (!line.startsWith("{")) continue; // the first may be cut
    try { yield JSON.parse(line); } catch { /* a cut or unfinished line */ }
  }
}

const oneLine = (text) => String(text ?? "").replace(/\s+/g, " ").trim().slice(0, 200);
// "/clear" or "exit" says nothing about the work.
const isCommand = (text) => /^(?:\/[a-z][\w:-]*(?:\s|$)|(?:exit|quit)$)/i.test(text);

// Claude's prompt history -> its conversations, newest first, each with its last message.
export function claudeConversations(text) {
  const found = new Map();
  for (const p of jsonLines(text)) {
    if (!/^[\w-]+$/.test(p.sessionId ?? "") || !p.project) continue;
    const prompt = oneLine(p.display);
    if (!prompt || isCommand(prompt)) continue;
    const c = found.get(p.sessionId) ?? { app: "claude", id: p.sessionId, folder: p.project, title: prompt, prompt, updated: 0 };
    if ((p.timestamp ?? 0) >= c.updated) {
      c.updated = p.timestamp ?? 0;
      c.prompt = prompt;
    }
    found.set(p.sessionId, c);
  }
  return [...found.values()].sort((a, b) => b.updated - a.updated);
}

// Where Claude keeps a conversation, from the home folder.
export const transcriptPath = (c) => `${CLAUDE}/projects/${c.folder.replace(/[^A-Za-z0-9]/g, "-")}/${c.id}.jsonl`;

// The name in a transcript's end: one the person gave it, else Claude's own.
export function transcriptTitle(text) {
  let own = null, given = null;
  for (const line of jsonLines(text)) {
    if (line.type === "ai-title" && line.aiTitle) own = line.aiTitle;
    if (line.type === "custom-title" && line.customTitle) given = line.customTitle;
  }
  return oneLine(given || own) || null;
}

// `tail` of several files puts "==> path <==" before each; of one, nothing.
export function tailSections(stdout, paths) {
  const out = new Map();
  const heads = new Map(paths.map((p) => [`==> ${p} <==`, p]));
  let lines = null;
  for (const line of stdout.split("\n")) {
    const path = heads.get(line);
    if (path) out.set(path, (lines = []));
    else if (lines) lines.push(line);
  }
  if (!out.size && paths.length === 1 && stdout) return new Map([[paths[0], stdout]]);
  return new Map([...out].map(([p, l]) => [p, l.join("\n")]));
}

// The same for Windows, which has no `tail`. No double quotes: they'd need escaping there.
export function tailScript(paths, bytes) {
  const list = paths.map((p) => `'${p.replace(/'/g, "''")}'`).join(",");
  return `$ErrorActionPreference='Stop'; $o=[Console]::OpenStandardOutput(); foreach($p in @(${list})) { `
    + "if (Test-Path -LiteralPath $p) { "
    + "$f=[IO.File]::Open((Resolve-Path -LiteralPath $p).ProviderPath,'Open','Read','ReadWrite'); "
    + `try { [void]$f.Seek(-[Math]::Min($f.Length,${bytes}),'End'); `
    + "$n=[string][char]10; $h=[Text.Encoding]::UTF8.GetBytes($n+'==> '+$p+' <=='+$n); "
    + "$o.Write($h,0,$h.Length); $f.CopyTo($o) } finally { $f.Close() } } }; $o.Flush()";
}

// The ends of some files in the home folder; a missing one is left out.
async function readEnds(exec, paths, bytes, home) {
  const options = { cwd: home, timeout: 15000 };
  const r = isWindowsPath(home)
    ? await exec("powershell", ["-NoProfile", "-NonInteractive", "-Command", tailScript(paths, bytes)], options)
    : await exec("tail", ["-c", String(bytes), ...paths], options);
  return tailSections(r.stdout, paths);
}

// The newest conversations, and beyond them each folder's last one, so no project is missing.
export function newest(list, most = MOST) {
  const folders = new Set();
  return list.filter((c, i) => {
    const key = folderKey(c.folder), first = !folders.has(key);
    folders.add(key);
    return i < most || first;
  });
}

// Claude Code's conversations. `memory` is kept by the caller between looks: `titles` (id ->
// { updated, title, gone }), so a transcript is read again only after a change, and with `deep`
// the conversations of a far longer history, which is read once.
export async function readClaude(exec, home, memory, { now = Date.now(), deep = false } = {}) {
  const titles = memory.titles ??= new Map();
  const prompts = `${CLAUDE}/history.jsonl`;
  const read = async (bytes) => claudeConversations((await readEnds(exec, [prompts], bytes, home)).get(prompts) ?? "");
  let found;
  if (deep && !memory.old) found = memory.old = await read(DEEP);
  else {
    found = await read(PROMPTS);
    if (deep) {
      // What the short look has is newer; the long one knows how a conversation began.
      const all = new Map(memory.old.map((c) => [c.id, c]));
      for (const c of found) all.set(c.id, { ...c, title: all.get(c.id)?.title ?? c.title });
      found = [...all.values()].sort((a, b) => b.updated - a.updated);
    }
  }
  const list = newest(found);
  const stale = list.filter((c) => titles.get(c.id)?.updated !== c.updated || now - c.updated < FRESH);
  for (let i = 0; i < stale.length; i += MOST) {
    const some = stale.slice(i, i + MOST);
    const ends = await readEnds(exec, some.map(transcriptPath), TRANSCRIPT, home);
    for (const c of some) {
      const end = ends.get(transcriptPath(c));
      // Claude deletes old transcripts, and one that's gone can't be resumed. It shortens the
      // name of a very long folder, so those count as there.
      titles.set(c.id, { updated: c.updated, title: transcriptTitle(end ?? "") ?? titles.get(c.id)?.title ?? c.title,
        gone: end === undefined && c.folder.length <= 180 });
    }
  }
  return list.map((c) => ({ ...c, title: titles.get(c.id).title, gone: titles.get(c.id).gone }));
}

// OpenCode's conversations in every folder, and the command that reached it (null: not installed).
export async function readOpencode(exec, home, known = null) {
  const own = isWindowsPath(home) ? ["opencode.exe", "opencode.cmd", `${home}\\.opencode\\bin\\opencode.exe`]
    : ["opencode", `${home}/.opencode/bin/opencode`];
  for (const command of new Set([known, ...own].filter(Boolean))) {
    let r;
    try {
      r = await exec(command, ["api", "session.list", "--param", "parentID=null", "--param", "archived=false",
        "--param", `limit=${SESSIONS}`], { timeout: 15000 });
    } catch { continue; } // not there
    if (r.code !== 0) throw new Error("OpenCode API unavailable");
    const items = (JSON.parse(r.stdout).data ?? []).map((s) => ({
      app: "opencode", id: s.id, folder: s.location?.directory ?? s.directory, title: oneLine(s.title) || "Untitled",
      prompt: "", updated: s.time?.updated ?? s.time?.created ?? 0,
    })).filter((c) => c.id && c.folder).sort((a, b) => b.updated - a.updated);
    return { items: newest(items), command };
  }
  return { items: [], command: null };
}

// `git status --porcelain --branch` as { branch, changed, ahead, behind }.
export function readStatus(stdout) {
  const [head = "", ...files] = stdout.split(/\r?\n/).filter(Boolean);
  const name = head.replace(/^## (?:No commits yet on )?/, "");
  const count = (word) => Number(new RegExp(` \\[(?:.*, )?${word} (\\d+)`).exec(name)?.[1] ?? 0);
  return { branch: name.startsWith("HEAD (") ? "(detached)" : name.split("...")[0].split(" ")[0], changed: files.length,
    ahead: count("ahead"), behind: count("behind") };
}

// A folder's branch and uncommitted files, or null where there is no repository.
export async function readGit(exec, folder) {
  try {
    const r = await exec("git", ["--no-optional-locks", "status", "--porcelain", "--branch"], { cwd: folder, timeout: 10000 });
    return r.code === 0 ? readStatus(r.stdout) : null;
  } catch { return null; }
}
