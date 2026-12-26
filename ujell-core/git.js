// A folder's git state in short. No imports from "herdr" here: test/ runs this file with node.

// `git status --porcelain=v2 --branch` -> { branch, upstream, ahead, behind, changes, conflicts }.
export function parseGit(text) {
  const g = { branch: null, upstream: false, ahead: 0, behind: 0, changes: 0, conflicts: 0 };
  for (const line of String(text).split(/\r?\n/)) {
    if (line.startsWith("# branch.head ")) g.branch = line.slice(14);
    else if (line.startsWith("# branch.upstream ")) g.upstream = true;
    else if (line.startsWith("# branch.ab ")) {
      const m = /\+(\d+) -(\d+)/.exec(line);
      if (m) { g.ahead = Number(m[1]); g.behind = Number(m[2]); }
    } else if (line.startsWith("u ")) g.conflicts++;
    else if (/^[12?] /.test(line)) g.changes++;
  }
  return g;
}

// The same of a folder, on this computer or another machine, without taking git's locks. Null
// where there is no repository, no git, or the machine is away.
export async function readGit(exec, folder, on = null) {
  try {
    const r = await exec("git", ["--no-optional-locks", "status", "--porcelain=v2", "--branch"], { cwd: folder, on, timeout: 10000 });
    return r.code === 0 ? parseGit(r.stdout) : null;
  } catch { return null; }
}
