// Past conversations of a folder, from what Claude Code and OpenCode keep themselves:
// nothing is stored here, so they're found after a restart too.
import { machineOf, opencodeCandidates, terminalSession } from "./opencode.js";

const CLAUDE = ".claude"; // in the home folder
const PROMPTS = 1024 * 1024; // how much of Claude's prompt history is read, from its end
const TRANSCRIPT = 64 * 1024; // and of each transcript: its title is written again every turn
const MOST = 30; // per program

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

const oneLine = (text) => text.replace(/\s+/g, " ").trim().slice(0, 200);
// "/clear" or "exit" isn't a conversation, nor a name for one.
const isCommand = (text) => /^(?:\/[a-z][\w:-]*(?:\s|$)|(?:exit|quit)$)/i.test(text);

// Claude's prompt history -> its conversations in `folders`, newest first.
export function claudeSessions(text, folders) {
  const wanted = new Set(folders.map(folderKey).filter(Boolean));
  const found = new Map();
  for (const p of jsonLines(text)) {
    if (!/^[\w-]+$/.test(p.sessionId ?? "") || !wanted.has(folderKey(p.project))) continue;
    const s = found.get(p.sessionId) ?? { app: "claude", id: p.sessionId, folder: p.project, title: "", updated: 0 };
    s.updated = Math.max(s.updated, p.timestamp ?? 0);
    const prompt = oneLine(String(p.display ?? ""));
    if (!s.title && prompt && !isCommand(prompt)) s.title = prompt;
    found.set(p.sessionId, s);
  }
  return [...found.values()].filter((s) => s.title).sort((a, b) => b.updated - a.updated);
}

// Where Claude keeps a conversation, from the home folder.
export const transcriptPath = (s) => `${CLAUDE}/projects/${s.folder.replace(/[^A-Za-z0-9]/g, "-")}/${s.id}.jsonl`;

// The name in a transcript's end: one the person gave it, else Claude's own.
export function transcriptTitle(text) {
  let own = null, given = null;
  for (const line of jsonLines(text)) {
    if (line.type === "ai-title" && line.aiTitle) own = line.aiTitle;
    if (line.type === "custom-title" && line.customTitle) given = line.customTitle;
  }
  return given || own ? oneLine(String(given || own)) : null;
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
async function readEnds(exec, paths, bytes, { machine, home }) {
  const options = { cwd: machine ? undefined : home, timeout: 15000 };
  const windows = () => exec("powershell", ["-NoProfile", "-NonInteractive", "-Command", tailScript(paths, bytes)], options);
  let r;
  if (!machine && isWindowsPath(home)) r = await windows();
  else {
    try { r = await exec("tail", ["-c", String(bytes), ...paths], options); }
    // Another machine's OS is unknown: without `tail`, it's Windows. Neither: it's away.
    catch (error) {
      if (!machine) throw error;
      r = await windows();
    }
  }
  return tailSections(r.stdout, paths);
}

async function readClaude(exec, folders, where) {
  const prompts = `${CLAUDE}/history.jsonl`;
  const text = (await readEnds(exec, [prompts], PROMPTS, where)).get(prompts);
  const list = claudeSessions(text ?? "", folders).slice(0, MOST);
  if (!list.length) return [];
  const ends = await readEnds(exec, list.map(transcriptPath), TRANSCRIPT, where);
  // Claude deletes old transcripts, and one that's gone can't be resumed. It shortens
  // the name of a very long folder, so those aren't looked for.
  return list.filter((s) => ends.has(transcriptPath(s)) || s.folder.length > 180)
    .map((s) => ({ ...s, title: transcriptTitle(ends.get(transcriptPath(s)) ?? "") ?? s.title }));
}

async function readOpencode(exec, folders, { machine, home, binary }) {
  const ask = (command, folder) => exec(command, ["api", "session.list", "--param", `directory=${folder}`,
    "--param", "parentID=null", "--param", "archived=false", "--param", `limit=${MOST}`], { timeout: 15000 });
  let command = null, first;
  for (const c of opencodeCandidates(machine, home, binary)) {
    try { first = await ask(c, folders[0]); command = c; break; } catch { /* not there */ }
  }
  if (!command) return []; // not installed
  const results = [first, ...await Promise.all(folders.slice(1).map((f) => ask(command, f)))];
  return results.flatMap((r) => {
    if (r.code !== 0) throw new Error("OpenCode API unavailable");
    return (JSON.parse(r.stdout).data ?? []).map((s) => ({ app: "opencode", id: s.id, folder: s.location?.directory ?? s.directory,
      title: oneLine(String(s.title ?? "")) || "Untitled", updated: s.time?.updated ?? s.time?.created ?? 0 }));
  }).filter((s) => s.id && s.folder);
}

// Both programs' conversations in `folders`, newest first, and the programs that couldn't be asked.
export async function readHistory(exec, folders, where) {
  const unique = [...new Map(folders.filter(Boolean).map((f) => [folderKey(f), f])).values()];
  if (!unique.length) return { items: [], failed: [] };
  const [claude, opencode] = await Promise.allSettled([readClaude(exec, unique, where), readOpencode(exec, unique, where)]);
  const items = [claude, opencode].flatMap((r) => (r.status === "fulfilled" ? r.value : []));
  const failed = [claude.status === "rejected" && "Claude Code", opencode.status === "rejected" && "OpenCode"].filter(Boolean);
  return { items: items.sort((a, b) => b.updated - a.updated), failed };
}

// The terminal that has a conversation open, so it isn't opened twice. OpenCode's sessions
// are known; Claude's only by the title it gives its terminal, within the space.
export function openTerminal(item, space, agents, { records, sessions }, clean) {
  const machine = space.machine ?? null;
  return agents.find((a) => {
    if (machineOf(a.address) !== machine) return false;
    if (item.app === "opencode") return terminalSession(a.address, records, sessions)?.id === item.id;
    return a.space === space.id && (a.app === "claude-code" || a.program?.key === "claude") && clean(a.title) === item.title;
  })?.address ?? null;
}
