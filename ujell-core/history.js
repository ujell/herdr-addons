// Past conversations, from what Claude Code and OpenCode keep themselves: nothing is stored or
// sent anywhere. Either those of some folders, on any machine (readHistory, for the Spaces panel's
// clock), or every folder's on this one (readClaude and readOpencode, for "Where was I?").
// No imports from "herdr" here: test/ runs this file with node. Each reader takes the caller's
// `exec`, so a call belongs to the mod that made it.
import { machineOf, opencodeCandidates, terminalSession } from "./opencode.js";

const CLAUDE = ".claude"; // in the home folder
const HISTORY = `${CLAUDE}/history.jsonl`;
const PROMPTS = 1024 * 1024; // how much of Claude's prompt history is read, from its end
const DEEP = 6 * PROMPTS; // the same, once, to go back forever; Herdr takes 8 MiB from a program
const TRANSCRIPT = 64 * 1024; // and of each transcript: its title is written again every turn
const IN_FOLDERS = 30; // conversations per program, see readHistory
const MOST = 40; // the newest ones of every folder, see newest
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
// "/clear" or "exit" isn't a conversation, nor a name for one.
const isCommand = (text) => /^(?:\/[a-z][\w:-]*(?:\s|$)|(?:exit|quit)$)/i.test(text);

// ---- Claude Code ------------------------------------------------------------------------------

// Claude's prompt history -> its conversations, newest first, each named by its first message and
// with its last one. `folders`: only those started in one of them.
export function claudeConversations(text, folders = null) {
  const wanted = folders && new Set(folders.map(folderKey).filter(Boolean));
  const found = new Map();
  for (const p of jsonLines(text)) {
    if (!/^[\w-]+$/.test(p.sessionId ?? "") || !p.project || (wanted && !wanted.has(folderKey(p.project)))) continue;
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

// Claude deletes old transcripts, and one that's gone can't be resumed. It shortens the name of a
// very long folder, so those count as there.
const isGone = (c, ends) => !ends.has(transcriptPath(c)) && c.folder.length <= 180;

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
async function readEnds(exec, paths, bytes, { machine = null, home }) {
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

// The newest conversations, and beyond them each folder's last one, so no project is missing.
export function newest(list, most = MOST) {
  const folders = new Set();
  return list.filter((c, i) => {
    const key = folderKey(c.folder), first = !folders.has(key);
    folders.add(key);
    return i < most || first;
  });
}

// Every folder's Claude Code conversations on this computer; one that can't be continued is
// `gone`. `memory` is kept by the caller between looks: `titles` (id -> { updated, title, gone }),
// so a transcript is read again only after a change, and with `deep` the conversations of a far
// longer history, which is read once.
export async function readClaude(exec, home, memory, { now = Date.now(), deep = false } = {}) {
  const titles = memory.titles ??= new Map();
  const read = async (bytes) => claudeConversations((await readEnds(exec, [HISTORY], bytes, { home })).get(HISTORY) ?? "");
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
    const ends = await readEnds(exec, some.map(transcriptPath), TRANSCRIPT, { home });
    for (const c of some) {
      titles.set(c.id, { updated: c.updated, gone: isGone(c, ends),
        title: transcriptTitle(ends.get(transcriptPath(c)) ?? "") ?? titles.get(c.id)?.title ?? c.title });
    }
  }
  return list.map((c) => ({ ...c, title: titles.get(c.id).title, gone: titles.get(c.id).gone }));
}

async function claudeIn(exec, folders, where) {
  const text = (await readEnds(exec, [HISTORY], PROMPTS, where)).get(HISTORY);
  const list = claudeConversations(text ?? "", folders).slice(0, IN_FOLDERS);
  if (!list.length) return [];
  const ends = await readEnds(exec, list.map(transcriptPath), TRANSCRIPT, where);
  return list.filter((c) => !isGone(c, ends))
    .map((c) => ({ ...c, title: transcriptTitle(ends.get(transcriptPath(c)) ?? "") ?? c.title }));
}

// ---- OpenCode ---------------------------------------------------------------------------------

const listArgs = (most, folder = null) => ["api", "session.list", ...(folder ? ["--param", `directory=${folder}`] : []),
  "--param", "parentID=null", "--param", "archived=false", "--param", `limit=${most}`];

function listed(r) {
  if (r.code !== 0) throw new Error("OpenCode API unavailable");
  return (JSON.parse(r.stdout).data ?? []).map((s) => ({
    app: "opencode", id: s.id, folder: s.location?.directory ?? s.directory, title: oneLine(s.title) || "Untitled",
    prompt: "", updated: s.time?.updated ?? s.time?.created ?? 0,
  })).filter((c) => c.id && c.folder);
}

// The answer of the first command that starts, and that command; null: OpenCode isn't installed.
async function askOpencode(exec, args, { machine = null, home, binary = null }) {
  for (const command of opencodeCandidates(machine, home, binary)) {
    try { return { command, result: await exec(command, args, { timeout: 15000 }) }; } catch { /* not there */ }
  }
  return null;
}

// Every folder's OpenCode conversations on this computer, and the command that reached it (null:
// not installed), to try first the next time.
export async function readOpencode(exec, home, known = null) {
  const answer = await askOpencode(exec, listArgs(SESSIONS), { home, binary: known });
  if (!answer) return { items: [], command: null };
  return { items: newest(listed(answer.result).sort((a, b) => b.updated - a.updated)), command: answer.command };
}

async function opencodeIn(exec, folders, where) {
  const first = await askOpencode(exec, listArgs(IN_FOLDERS, folders[0]), where);
  if (!first) return [];
  const rest = await Promise.all(folders.slice(1).map((f) => exec(first.command, listArgs(IN_FOLDERS, f), { timeout: 15000 })));
  return [first.result, ...rest].flatMap(listed);
}

// ---- Both -------------------------------------------------------------------------------------

// Both programs' conversations started in `folders` that can be continued, newest first, and the
// programs that couldn't be asked. `where`: { machine (null: this one; exec must run there), home,
// binary (OpenCode's command, if known) }.
export async function readHistory(exec, folders, where) {
  const unique = [...new Map(folders.filter(Boolean).map((f) => [folderKey(f), f])).values()];
  if (!unique.length) return { items: [], failed: [] };
  const [claude, opencode] = await Promise.allSettled([claudeIn(exec, unique, where), opencodeIn(exec, unique, where)]);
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
