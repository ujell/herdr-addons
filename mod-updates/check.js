// Compares the installed mods with the branch a checkout follows on its git server.
//
// Installed mods are copies, so a pulled checkout says nothing about them: each installed file is
// compared with the server's. One that differs is old if the server's history once had it, and
// the person's own work if not, which is no reason to announce an update.
// No imports from "herdr" here: test/ runs this file with node.

// Files Herdr doesn't run. An old copy of one is no update worth telling about.
const isExtra = (path) => /^[^/]+\/(test|tools)\//.test(path) || /(\.md|\.d\.ts|\/jsconfig\.json)$/i.test(path);

const lines = (text) => text.split(/\r?\n/).filter(Boolean);
const SUBJECTS = 5;
const ARGS_LENGTH = 20000; // a Windows command line holds 32k characters

// `paths` in groups that each fit on a command line.
export function batches(paths, limit) {
  const out = [];
  let length = Infinity;
  for (const path of paths) {
    if (length + path.length + 3 > limit) {
      out.push([]);
      length = 0;
    }
    out.at(-1).push(path);
    length += path.length + 3; // a space and two quotes
  }
  return out;
}

// `git diff-index --raw` as [{ mod, path, theirs, missing }]; `theirs` is the server's blob.
export function readDiff(text) {
  const out = [];
  for (const line of lines(text)) {
    const m = /^:\d+ \d+ ([0-9a-f]+) [0-9a-f]+ ([A-Z])\d*\t(.+)$/.exec(line);
    // A: the checkout's index has it and the server doesn't, so it's the person's own.
    if (m && m[2] !== "A") out.push({ mod: m[3].split("/")[0], path: m[3], theirs: m[1], missing: m[2] === "D" });
  }
  return out;
}

// The mods to update. `ours` maps a path to the installed file's blob, `known` holds every blob
// the server's history has.
export function outdated(changes, ours, known) {
  const mods = new Map();
  for (const c of changes) {
    if (!mods.has(c.mod)) mods.set(c.mod, { old: 0, missing: 0, own: 0, installed: true });
    const mod = mods.get(c.mod);
    if (c.missing && c.path === `${c.mod}/mod.json`) mod.installed = false;
    if (isExtra(c.path)) continue;
    if (c.missing) mod.missing++;
    else if (ours.get(c.path) === c.theirs) continue; // only its mode differs
    else if (known.has(ours.get(c.path))) mod.old++;
    else mod.own++;
  }
  return [...mods].filter(([, m]) => m.installed && (m.old > 0 || (m.missing > 0 && m.own === 0)))
    .map(([name]) => name).sort();
}

// `git(args, cwd)` runs git and resolves with its output, or rejects. Only the fetch writes
// anything: the checkout's record of the server's branches. Resolves with
// { mods, behind, subjects, ref, offline }; `offline` is the fetch's error, and the rest then
// comes from the last fetch that worked.
export async function check(git, repo, modsDir) {
  const ref = (await git(["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{upstream}"], repo)).trim();
  const gitDir = (await git(["rev-parse", "--absolute-git-dir"], repo)).trim();
  let offline = null;
  try {
    await git(["-c", "credential.interactive=false", "fetch", "--quiet"], repo);
  } catch (e) {
    offline = String(e?.message ?? e);
  }

  const behind = Number(await git(["rev-list", "--count", `HEAD..${ref}`], repo));
  const subjects = behind ? lines(await git(["log", "--format=%s", `-${SUBJECTS}`, `HEAD..${ref}`], repo)) : [];

  // Git reads the mods folder as if it were the checkout's, so line endings are converted as they
  // were when it was checked out (Windows). The checkout's index is only read.
  const installed = (args) => git(["--no-optional-locks", `--git-dir=${gitDir}`, "--work-tree=.", "-c", "core.quotePath=false", ...args], modsDir);
  const tree = lines(await git(["-c", "core.quotePath=false", "ls-tree", "-r", "--full-tree", "--name-only", ref], repo));
  const names = tree.map((f) => /^([^/]+)\/mod\.json$/.exec(f)?.[1]).filter(Boolean);
  let mods = [];
  if (names.length) {
    // Not `git diff`: it writes what it learned into the checkout's index, --no-optional-locks or
    // not. diff-index lists every file whose times differ from the index, so nearly all of them,
    // and the hashes then tell which really changed.
    const changes = readDiff(await installed(["diff-index", "--raw", "--no-abbrev", "--no-renames", ref, "--", ...names]));
    // A file the checkout hasn't pulled yet isn't in its index, and looks missing if installed.
    if (changes.some((c) => c.missing)) {
      const others = new Set(lines(await installed(["ls-files", "--others", "--", ...names])));
      for (const c of changes) if (others.has(c.path)) c.missing = false;
    }
    const files = changes.filter((c) => !c.missing && !isExtra(c.path));
    const ours = new Map();
    for (const some of batches(files.map((c) => c.path), ARGS_LENGTH)) {
      const hashes = lines(await installed(["hash-object", "--", ...some]));
      some.forEach((path, i) => ours.set(path, hashes[i]));
    }
    const differ = files.some((c) => ours.get(c.path) !== c.theirs);
    const known = new Set(differ ? lines(await git(["rev-list", "--objects", ref], repo)).map((l) => l.split(" ")[0]) : []);
    mods = outdated(changes, ours, known);
  }
  return { mods, behind, subjects, ref, offline };
}

const plural = (n, one) => `${n} ${one}${n === 1 ? "" : "s"}`;

// What to show for a result, as { text, tip }, or null when all is up to date.
export function announce({ mods, behind, subjects, ref }) {
  if (!mods.length && !behind) return null;
  const parts = [];
  if (mods.length) parts.push(`Newer on ${ref}: ${mods.join(", ")}`);
  if (behind) {
    const more = behind - subjects.length;
    parts.push(`${plural(behind, "commit")} to pull: ${subjects.join("; ")}${more > 0 ? `; and ${more} more` : ""}`);
  } else {
    parts.push("the checkout is up to date, the installed copies aren't");
  }
  parts.push("click to check again");
  return { text: mods.length ? plural(mods.length, "mod update") : plural(behind, "new commit"), tip: parts.join(" · ") };
}
