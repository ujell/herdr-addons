import { exec, home } from "herdr";
import { isWindowsPath, joinPath, spaceAncestors } from "./model.js";

// PowerShell's single-quoted strings also recognize typographic quotes.
const psLiteral = (text) => `'${text.replace(/['‘’‚‛]/g, "$&$&")}'`;

function powershell(script, options) {
  return exec("powershell", [
    "-NoProfile", "-NonInteractive", "-Command",
    `[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false); $ErrorActionPreference = 'Stop'; ${script}`,
  ], options);
}

export async function configHome() {
  const userHome = home();
  try {
    const result = isWindowsPath(userHome)
      ? await powershell("[Console]::Write([string]$env:XDG_CONFIG_HOME)")
      : await exec("printenv", ["XDG_CONFIG_HOME"]);
    const path = result.stdout.replace(/\r?\n$/, "");
    if (result.code === 0 && spaceAncestors(path).length) return path;
  } catch { /* Use the default when the environment cannot be queried. */ }
  return joinPath(userHome, ".config");
}

// Return full names; NUL separators also support POSIX filenames with newlines.
export async function listMarkdown(folders, on = {}, recursive = false) {
  if (!folders.length) return [];
  if (isWindowsPath(folders[0])) {
    const paths = folders.map(psLiteral).join(", ");
    const result = await powershell(
      `foreach ($p in @(${paths})) { if (Test-Path -LiteralPath $p -PathType Container) {
        Get-ChildItem -LiteralPath $p -File -Filter '*.md' ${recursive ? "-Recurse" : ""} |
          ForEach-Object { [Console]::Write($_.FullName + [char]0) }
      } }`, on);
    if (result.code !== 0) throw new Error(result.stderr || "Couldn't list agent folders.");
    return result.stdout.split("\0").filter(Boolean).sort();
  }
  const result = recursive
    ? await exec("find", [...folders, "-type", "f", "-name", "*.md", "-print0"], on)
    : await exec("sh", ["-c", 'for d do for p in "$d"/*.md; do if [ -f "$p" ]; then printf "%s\\0" "$p"; fi; done; done', "agents", ...folders], on);
  // Recursive scans pass multiple optional roots; find returns nonzero for missing ones.
  if (!recursive && result.code !== 0) throw new Error(result.stderr || "Couldn't list agent folders.");
  return result.stdout.split("\0").filter(Boolean).sort();
}

export async function moveToBackup(path, dir, target) {
  if (isWindowsPath(path)) {
    const result = await powershell(
      `[void][IO.Directory]::CreateDirectory(${psLiteral(dir)}); [IO.File]::Move(${psLiteral(path)}, ${psLiteral(target)})`);
    if (result.code !== 0) throw new Error(result.stderr || "Couldn't move the agent.");
    return;
  }
  const result = await exec("sh", [
    "-c", 'mkdir -p "$1" && mv "$2" "$3"', "agent-backup", dir, path, target,
  ]);
  if (result.code !== 0) throw new Error(result.stderr || "Couldn't move the agent.");
}
