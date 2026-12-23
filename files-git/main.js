// The focused terminal's folder as a tree, like Herdr's own Files, with git in it: what is new,
// changed or deleted, in every repository of the folder. Files open formatted (Markdown), as
// source, or as their changes. It only reads: nothing is written, not even git's index.
//
// props.markdown "source" opens Markdown files as source first; props.bare leaves the frame out.
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, v_virtual_list, Editor, EditorState, Scrollbar, TextView } from "gpui-base";
import { spaces, panes, focused, exec, readTextFile, watchFolder, theme, settings, window as app, props } from "herdr";
import {
  addCounts, diffRows, forReading, isMarkdown, join, linkTarget, modesOf, nameOf, newRows, parentOf, parseStatus, sorted, summarize, withDeleted,
} from "./model.js";

const LANG = { ts: "js", tsx: "js", mts: "js", cts: "js", jsx: "js", mjs: "js", toml: "yaml", jsonc: "json", svelte: "html", vue: "html" };
const PER_FOLDER = 500, TOTAL = 5000, MAX_TEXT = 400000, MAX_REPOS = 30;
const LABELS = { formatted: "Formatted", source: "Source", changes: "Changes" };
const WORDS = { A: "New", M: "Changed", D: "Deleted", U: "In conflict" };
// Reads write nothing under .git (no index refresh or lock, no fsmonitor cookie): the folder
// watch would see it, and every refresh would start the next one.
const READ = ["--no-optional-locks", "--literal-pathspecs", "-c", "core.fsmonitor=false", "-c", "diff.autoRefreshIndex=false"];

function location() {
  const space = spaces().find((s) => s.active), f = focused();
  const pane = f?.pane ? panes().find((p) => p.pane === f.pane) : null;
  const on = f?.pane === null ? (f.terminal?.includes("/") ? f.terminal.split("/")[0] : null) : space?.machine ?? null;
  return { cwd: pane?.cwd || f?.cwd || space?.folder, on };
}
const key = () => JSON.stringify(location());
const under = (root, path) => (path ? `${root.endsWith("/") ? root : `${root}/`}${path}` : root);

// ---- The folder, on any system ------------------------------------------------------------------

// Runs `script` in sh, or `windows` in PowerShell where there is no sh, with the folder as $1 or $p.
async function onFolder(script, windows, path, on) {
  const powershell = async () => {
    // Windows PowerShell otherwise uses the console code page; exec decodes UTF-8.
    // It reads curly single quotes as quotes too, so they're doubled like '.
    const r = await exec("powershell", ["-NoProfile", "-Command",
      `[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false); & { param($p) ${windows} } '${path.replace(/['‘’‚‛]/g, "$&$&")}'`], { on });
    if (r.code !== 0) throw new Error(r.stderr || "Cannot list this folder");
    const found = JSON.parse(r.stdout || "[]");
    return Array.isArray(found) ? found : [found];
  };
  if (!on && app()?.platform === "windows" && !settings()?.wsl) return powershell();
  try {
    const r = await exec("sh", ["-c", script, "files-git", path], { on });
    if (r.code !== 0) throw new Error(r.stderr || "Cannot list this folder");
    return r.stdout.split("\0").slice(0, -1);
  } catch (e) {
    if (on && String(e).includes("cannot start sh: program not found")) return powershell();
    throw e;
  }
}

// { entries: [{ name, dir }], repo: whether a repository starts here }
async function directory(path, on) {
  // On Windows links keep directory attributes even when dangling: check their target. Other
  // reparse points (OneDrive's folders) have no LinkType and are folders.
  const found = await onFolder(
    'n=0; for p in "$1"/* "$1"/.[!.]* "$1"/..?*; do [ -e "$p" ] || [ -L "$p" ] || continue; name=${p##*/}; if [ -d "$p" ]; then kind=d; else kind=f; fi; printf "%s%s\\0" "$kind" "$name"; [ "$name" = .git ] || n=$((n+1)); [ "$n" -gt 500 ] && break; done; [ -e "$1/.git" ] && printf "d.git\\0"; test -d "$1"',
    "$i = @(Get-ChildItem -LiteralPath $p -Force -ErrorAction Stop | Where-Object Name -ne '.git' | Select-Object -First 501 | ForEach-Object { $(if ($_.PSIsContainer -and (-not ($_.Attributes -band [IO.FileAttributes]::ReparsePoint) -or -not $_.LinkType -or ($_.Target -and [IO.Directory]::Exists(([IO.Path]::Combine([IO.Path]::GetDirectoryName($_.FullName), $_.Target[0])))))) { 'd' } else { 'f' }) + $_.Name }); if (Test-Path -LiteralPath (Join-Path $p '.git')) { $i += 'd.git' }; ConvertTo-Json -Compress -InputObject $i",
    path, on);
  const entries = found.map((line) => ({ name: line.slice(1), dir: line[0] === "d" }));
  return { entries: entries.filter((e) => e.name !== ".git"), repo: entries.some((e) => e.name === ".git") };
}

// The repositories one and two folders down. Not in the home folder or above it: that would look
// into every project there is, and into folders macOS asks about.
const repositories = (path, on) => onFolder(
  'case "$HOME/" in "$1"/*) exit 0;; esac; [ "$1" = / ] && exit 0; n=0; for p in "$1"/*/.git "$1"/*/*/.git; do [ -e "$p" ] || continue; p=${p%/.git}; printf "%s\\0" "${p#"$1"/}"; n=$((n+1)); [ "$n" -ge 30 ] && break; done; exit 0',
  "$b = (Get-Item -LiteralPath $p).FullName.TrimEnd('\\') + '\\'; if (($HOME.TrimEnd('\\') + '\\').StartsWith($b, [StringComparison]::OrdinalIgnoreCase)) { '[]'; return }; $one = @(Get-ChildItem -LiteralPath $p -Directory -ErrorAction SilentlyContinue); $two = @($one | ForEach-Object { Get-ChildItem -LiteralPath $_.FullName -Directory -ErrorAction SilentlyContinue }); $i = @($one + $two | Where-Object { $_ -and (Test-Path -LiteralPath (Join-Path $_.FullName '.git')) } | Select-Object -First 30 | ForEach-Object { $_.FullName.Substring($b.Length).Replace('\\', '/') }); ConvertTo-Json -Compress -InputObject $i",
  path.length > 1 ? path.replace(/\/$/, "") : path, on);

// What git says about the folder `dir` of `root`, or null when no repository starts there.
// The top folder may also be somewhere inside one.
async function readRepo(root, dir, on) {
  const git = (...args) => exec("git", [...READ, ...args], { cwd: under(root, dir), on });
  const at = await git("rev-parse", "--show-prefix");
  const prefix = at.stdout.replace(/\r?\n$/, "");
  if (at.code !== 0 || (dir && prefix)) return null;
  const status = await git("status", "--porcelain=v2", "--branch", "-z", "--no-renames", "--untracked-files=all", "--", ".");
  if (status.code !== 0) return { ...parseStatus("", dir, prefix), failed: status.stderr.trim().split("\n")[0] || "git status failed" };
  const repo = parseStatus(status.stdout, dir, prefix);
  if (repo.files.length > TOTAL) {
    repo.files.length = TOTAL;
    repo.limited = true;
  }
  if (!repo.initial && repo.files.some((f) => !f.fresh)) {
    const counts = await git("diff", "HEAD", "--numstat", "-z", "--no-renames", "--no-ext-diff", "--no-textconv", "--", ".");
    if (counts.code === 0) addCounts(repo, counts.stdout);
  }
  return repo;
}

export default class FilesGit extends View {
  init(_props, cx) {
    this.saved = new Map(); // what was open in the folders looked at before
    this.changedOnly = false;
    this.forget();
    this.refresh(cx);
    cx.timer.every(500, (cx) => this.refreshIfDue(cx));
  }

  forget() {
    this.entries = new Map(); // folder -> its entries
    this.folders = new Set(); // the open ones
    this.pending = new Set();
    this.repos = [];
    this.marks = new Map();
    this.counts = new Map();
    this.error = null;
    this.limited = false;
    this.close();
  }

  // ---- Keeping up ---------------------------------------------------------------------------------

  current(context) {
    return this.context === context && key() === context.key;
  }

  refreshIfDue(cx) {
    const active = app()?.active !== false, context = this.context;
    const refocused = active && this.windowActive === false;
    this.windowActive = active;
    if (!context || !active || context.loading) return;
    if (refocused) context.nextAt = 0;
    const now = Date.now();
    if ((context.dirty && now >= context.nextAt) || now >= context.pollAt || (refocused && !context.watch)) this.refresh(cx);
  }

  watch(context, cx) {
    if (context.on || context.watch) return;
    const watch = context.watch = {};
    cx.spawn(async (cx) => {
      try {
        while (this.context === context) {
          watch.pending = watchFolder(context.cwd);
          const paths = await watch.pending;
          if (paths.length && this.context === context) {
            context.dirty = true;
            this.refreshIfDue(cx);
          }
        }
      } catch { /* too many folders: the timer still looks */ }
      if (context.watch === watch) context.watch = null;
    });
  }

  // Goes to the focused terminal's folder, and reads everything shown again.
  refresh(cx) {
    const { cwd, on } = location(), next = key();
    if (next !== this.context?.key) {
      if (this.context) {
        this.saved.set(this.context.key, { folders: this.folders, file: this.file, mode: this.mode });
        this.context.watch?.pending?.cancel();
      }
      const saved = this.saved.get(next);
      this.forget();
      this.context = { key: next, cwd, on, nested: new Set(), nextAt: 0, pollAt: 0, lookAt: 0 };
      this.folders = new Set(saved?.folders);
      if (saved?.file) this.show(saved.file, cx, saved.mode);
    }
    const context = this.context;
    if (!cwd) {
      context.pollAt = Date.now() + 10000;
      return;
    }
    if (context.loading) return;
    context.loading = true;
    context.dirty = false;
    const started = Date.now();
    cx.spawn(async (cx) => {
      try {
        this.watch(context, cx);
        this.limited = false;
        await this.loadFolder("", context);
        for (const path of this.folders) {
          if (!this.current(context)) return;
          // A folder that is gone may still have deleted files to show.
          await this.loadFolder(path, context).catch(() => this.entries.set(path, []));
        }
        if (this.current(context)) this.error = null;
        cx.notify();
        const repos = await this.readRepos(context);
        if (!this.current(context)) return;
        this.repos = repos;
        const { marks, folders } = summarize(repos);
        this.marks = marks;
        this.counts = folders;
        if (this.file) await this.read(this.file, context);
      } catch (e) {
        if (this.current(context)) this.error = String(e?.message ?? e);
      } finally {
        // Slow folders are read less often.
        const now = Date.now(), took = now - started, rest = took < 500 ? 1000 : Math.min(60000, 5 * took);
        context.nextAt = now + rest;
        context.pollAt = now + Math.max(10000, rest);
        context.loading = false;
        cx.notify();
      }
    });
  }

  async loadFolder(path, context) {
    const { entries, repo } = await directory(under(context.cwd, path), context.on);
    if (!this.current(context) || (path && !this.folders.has(path))) return;
    if (repo && path && !context.nested.has(path)) {
      context.nested.add(path);
      context.dirty = true;
    }
    const used = [...this.entries].reduce((n, [p, e]) => (p === path ? n : n + e.length), 0);
    this.entries.set(path, sorted(entries.slice(0, Math.max(0, Math.min(PER_FOLDER, TOTAL - used)))));
    if (entries.length > PER_FOLDER || used + entries.length > TOTAL) this.limited = true;
  }

  // The repository the folder is in, and those inside it.
  async readRepos(context) {
    const { cwd, on, nested } = context;
    if (Date.now() >= context.lookAt) {
      context.lookAt = Date.now() + 30000;
      for (const dir of await repositories(cwd, on).catch(() => [])) nested.add(dir);
    }
    const found = [], seen = new Set();
    let next = ["", ...nested];
    while (next.length && this.current(context)) {
      const now = next.splice(0, 6).filter((dir) => !seen.has(dir) && seen.size < MAX_REPOS && seen.add(dir));
      for (const [i, repo] of (await Promise.all(now.map((dir) => readRepo(cwd, dir, on).catch(() => null)))).entries()) {
        if (!repo) {
          nested.delete(now[i]);
          continue;
        }
        found.push(repo);
        for (const dir of repo.nested) nested.add(dir);
        next.push(...repo.nested);
      }
    }
    return found.sort((a, b) => a.dir.localeCompare(b.dir));
  }

  toggle(path, cx) {
    if (this.folders.has(path)) {
      for (const folder of [...this.folders]) if (folder === path || folder.startsWith(`${path}/`)) {
        this.folders.delete(folder);
        this.entries.delete(folder);
      }
    } else {
      this.folders.add(path);
      if (!this.pending.has(path)) {
        const context = this.context;
        this.pending.add(path);
        cx.spawn(async (cx) => {
          await this.loadFolder(path, context).catch(() => { if (this.current(context)) this.entries.set(path, []); });
          if (this.context === context) this.pending.delete(path);
          cx.notify();
        });
      }
    }
    cx.notify();
  }

  // ---- The open file ------------------------------------------------------------------------------

  close() {
    this.code?.release();
    this.code = null;
    this.file = null;
    this.text = undefined; // undefined: not read yet; null: can't be shown
    this.fileError = null;
    this.mode = null;
    this.rows = null;
  }

  show(path, cx, mode = null) {
    this.close();
    this.file = path;
    this.mode = mode;
    const context = this.context;
    cx.spawn(async (cx) => {
      await this.read(path, context);
      cx.notify();
    });
    cx.notify();
  }

  // Reads the open file and its changes; what is on screen is only replaced when it differs.
  async read(path, context) {
    const { cwd, on } = context, mark = this.marks.get(path);
    let text = null, error = null, rows = null;
    try {
      text = await readTextFile(under(cwd, path), { on });
      if (text === null) error = "This file is no longer there";
      else if (text.includes("\0")) [text, error] = [null, "Binary file · no text preview"];
    } catch {
      error = "Cannot preview this file (binary, too large, or unreadable)";
    }
    if (mark) {
      try {
        if (mark.fresh || (mark.repo.initial && mark.letter !== "D")) rows = text === null ? [{ kind: "", text: error }] : newRows(text);
        else if (mark.repo.initial) rows = [{ kind: "", text: "Added and deleted before the first commit" }];
        else {
          const r = await exec("git", [...READ, "diff", "HEAD", "--no-renames", "--no-ext-diff", "--no-textconv", "--no-color", "--", mark.local], { cwd: under(cwd, mark.repo.dir), on });
          if (r.code !== 0) throw new Error(r.stderr.trim());
          rows = diffRows(r.stdout);
        }
      } catch (e) {
        rows = [{ kind: "", text: `Cannot show the changes: ${e?.message ?? e}` }];
      }
    }
    if (this.file !== path || !this.current(context)) return;
    this.rows = rows;
    this.fileError = error;
    if (text !== this.text) {
      this.text = text;
      this.reading = text !== null && isMarkdown(path) ? forReading(text.slice(0, MAX_TEXT)) : null;
      if (text === null) {
        this.code?.release();
        this.code = null;
      } else this.code?.set_value(this.source());
    }
    const modes = this.modes();
    if (!modes.includes(this.mode)) this.mode = modes[0];
    this.makeEditor();
  }

  modes() {
    return modesOf({ path: this.file, mark: this.marks.get(this.file), text: this.text ?? null }, props()?.markdown === "source");
  }

  source() {
    return this.text.length > MAX_TEXT ? `${this.text.slice(0, MAX_TEXT)}\n… (file truncated)` : this.text;
  }

  // Not from render: a new state needs a call from the window.
  makeEditor() {
    if (this.mode !== "source" || this.code || typeof this.text !== "string") return;
    const t = theme(), name = nameOf(this.file), ext = name.includes(".") ? name.split(".").pop().toLowerCase() : "txt";
    this.code = EditorState.new({ language: isMarkdown(name) ? "markdown" : LANG[ext] ?? ext, readonly: true, value: this.source(), soft_wrap: isMarkdown(name),
      syntax: { keyword: t.ansi5, string: t.ansi2, comment: t.dim, function: t.ansi4, type: t.ansi3, number: t.ansi1, constant: t.ansi6 } });
  }

  setMode(mode, cx) {
    this.mode = mode;
    this.makeEditor();
    cx.notify();
  }

  follow(link, cx) {
    const to = linkTarget(this.file, link);
    if (to?.url) cx.open_url(to.url);
    else if (to?.path) this.show(to.path, cx);
  }

  // ---- Drawing ------------------------------------------------------------------------------------

  color(letter, t) {
    return { A: t.ansi2, M: t.ansi3, D: t.ansi1, U: t.ansi1 }[letter] ?? t.foreground;
  }

  lines(file, t) {
    return [file.add > 0 && div().flex_none().text_size(11).text_color(t.ansi2).child(`+${file.add}`),
      file.del > 0 && div().flex_none().text_size(11).text_color(t.ansi1).child(`−${file.del}`)].filter(Boolean);
  }

  // A repository's branch, and what there is to push and pull.
  branch(repo, t) {
    const text = repo.failed ? "git failed" : [repo.branch === "(detached)" ? "no branch" : repo.branch, repo.ahead && `↑${repo.ahead}`, repo.behind && `↓${repo.behind}`].filter(Boolean).join(" ");
    return div().id(`branch-${repo.dir}`).min_w(0).max_w(150).truncate().text_size(11).text_color(repo.failed ? t.blocked : t.dim)
      .tooltip(repo.failed ?? `${repo.branch}${repo.ahead ? `, ${repo.ahead} to push` : ""}${repo.behind ? `, ${repo.behind} to pull` : ""}`).child(text);
  }

  segmented(t, id, options, now, pick) {
    return h_flex().flex_none().p(2).gap(2).rounded(7).bg(t.raised)
      .children(options.map(([value, label]) => div().id(`${id}-${value}`).px(8).py(2).rounded(5).text_size(11.5).cursor_pointer()
        .bg(value === now ? t.selected : "#00000000").text_color(value === now ? t.foreground : t.muted)
        .on_click((_e, cx) => pick(value, cx)).child(label)));
  }

  tree(prefix, depth, out, t) {
    if (depth > 40) return out;
    for (const entry of withDeleted(this.entries.get(prefix) ?? [], prefix, this.marks)) {
      if (out.length >= TOTAL) break;
      const path = join(prefix, entry.name), open = this.folders.has(path);
      const mark = this.marks.get(path), inside = entry.dir ? this.counts.get(path) : null;
      const repo = entry.dir ? this.repos.find((r) => r.dir === path) : null;
      const letter = mark?.letter ?? (entry.gone ? "D" : inside?.letter);
      out.push(h_flex().id(`file-${path}`).h(28).flex_none().pl(8 + depth * 18).pr(8).gap(7).items_center().rounded(7).cursor_pointer().hover((s) => s.bg(t.hover))
        .on_click((_e, cx) => (entry.dir ? this.toggle(path, cx) : this.show(path, cx)))
        .child(entry.dir ? svg(`mods/files/chevron-${open ? "down" : "right"}.svg`).size(12).flex_none().text_color(t.dim) : div().w(12).flex_none())
        .child(svg(`mods/files/${entry.dir ? "folder" : "file"}.svg`).size(14).flex_none().text_color(t.muted))
        .child(div().flex_1().min_w(0).truncate().text_color(letter ? this.color(letter, t) : t.foreground).when(Boolean(entry.gone), (el) => el.opacity(0.65)).child(entry.name))
        .when(Boolean(repo), (el) => el.child(this.branch(repo, t)))
        .when(Boolean(inside), (el) => el.child(div().id(`count-${path}`).flex_none().text_size(11).text_color(this.color(letter, t)).tooltip(`${inside.count} changed inside`).child(String(inside.count))))
        .when(Boolean(mark), (el) => el.child(div().id(`mark-${path}`).flex_none().text_size(11).text_color(this.color(mark.letter, t)).tooltip(WORDS[mark.letter]).child(mark.letter))));
      if (entry.dir && open) this.tree(path, depth + 1, out, t);
    }
    return out;
  }

  // Every changed file, under its repository when there is more than the folder's own.
  changed(t) {
    const out = [], titled = this.repos.some((r) => r.dir);
    for (const repo of this.repos) {
      if (!repo.files.length && !repo.failed) continue;
      if (titled) {
        out.push(h_flex().h(28).flex_none().px(8).gap(8).items_center()
          .child(div().flex_1().min_w(0).truncate().text_size(12).font_semibold().child(repo.dir || nameOf(this.context.cwd.replace(/[\\/]+$/, "").replace(/\\/g, "/"))))
          .child(this.branch(repo, t)));
      }
      if (repo.failed) out.push(div().px(8).pb(6).text_size(11).text_color(t.blocked).child(repo.failed));
      for (const file of repo.files) {
        if (out.length >= 1000) return [...out, this.note(t, "The first 1,000 changed files are shown")];
        const folder = parentOf(file.local);
        out.push(h_flex().id(`changed-${file.path}`).h(28).flex_none().px(8).gap(8).items_center().rounded(7).cursor_pointer().hover((s) => s.bg(t.hover))
          .tooltip(`${WORDS[file.letter]}: ${file.path}`).on_click((_e, cx) => this.show(file.path, cx, "changes"))
          .child(div().w(12).flex_none().text_size(11).text_color(this.color(file.letter, t)).child(file.letter))
          .child(h_flex().flex_1().min_w(0).gap(6)
            .child(div().min_w(0).truncate().child(nameOf(file.local)))
            .child(div().flex_1().min_w(0).truncate().text_size(11).text_color(t.dim).child(folder)))
          .children(this.lines(file, t)));
      }
    }
    return out;
  }

  note(t, text) {
    return div().p(8).text_size(12).text_color(t.dim).child(text);
  }

  list(t) {
    if (this.changedOnly) {
      const rows = this.changed(t);
      return rows.length ? rows : [this.note(t, this.context?.loading && !this.repos.length ? "Looking for changes…" : this.repos.length ? "No uncommitted changes" : "No git repository in this folder")];
    }
    const rows = this.tree("", 0, [], t);
    if (this.error || !rows.length) rows.push(this.note(t, this.error || (this.context?.loading ? "Loading files…" : this.context?.cwd ? "No files" : "No folder")));
    if (this.limited) rows.push(this.note(t, "File list limited to 500 entries per folder and 5,000 total"));
    return rows;
  }

  diff(t) {
    const rows = this.rows ?? [], size = settings().font_size;
    const height = Math.ceil(size * 1.8), column = size * 0.64;
    const gutter = Math.ceil(Math.max(4, String(rows.reduce((n, r) => Math.max(n, r.number ?? 0), 0)).length) * column) + 2;
    const longest = rows.reduce((n, r) => Math.max(n, r.text.length), 0);
    const line = ({ kind, number, text }) => {
      if (kind === "@" || kind === "") return div().w_full().px(12).h(height).flex_none().truncate().bg(kind ? t.raised : "#00000000").text_color(t.dim).child(text);
      return h_flex().w_full().h(height).flex_none().gap(10).when(kind === "+", (el) => el.bg(`${t.ansi2}18`)).when(kind === "-", (el) => el.bg(`${t.ansi1}18`))
        .child(div().w(gutter).flex_none().text_right().text_color(t.dim).child(String(number)))
        .child(div().flex_1().min_w(0).truncate().child(text));
    };
    return div().flex_1().min_h(0).relative().font_family(settings().font_family ?? "JetBrains Mono").text_size(size)
      .child(div().id("files-git-diff-x").size_full().overflow_x_scrollbar()
        .child(div().w_full().min_w(Math.max(260, longest * column + gutter + 20)).h_full()
          .child(v_virtual_list("files-git-diff", rows.length, height, (i) => String(i), (range) => rows.slice(range.start, range.end).map(line)).size_full())))
      .child(Scrollbar.vertical("files-git-diff").viewport_from_layout().absolute().inset_0());
  }

  content(t) {
    if (this.text === undefined) return this.note(t, "Loading file…");
    if (this.mode === "changes") return this.diff(t);
    if (this.mode === "formatted" && this.reading !== null) {
      return div().id(`read-${this.file}`).flex_1().min_h(0).overflow_y_scrollbar()
        .child(div().w_full().px(16).py(12).child(TextView.markdown(`md-${this.file}`, this.reading).selectable(true).on_link_click((url, cx) => this.follow(url, cx))));
    }
    if (this.code) return Editor.new(this.code).font_family(settings().font_family).text_size(settings().font_size).flex_1().min_h(0);
    return this.note(t, this.fileError || "Loading file…");
  }

  render(cx) {
    if (key() !== this.context?.key) this.refresh(cx);
    else this.refreshIfDue(cx);
    const t = theme(), bare = props()?.bare === true, file = this.file;
    const mark = file ? this.marks.get(file) : null, modes = file ? this.modes() : [];
    const total = this.repos.reduce((n, r) => n + r.files.length, 0), top = this.repos.find((r) => !r.dir);
    const folder = this.context?.cwd?.split(/[\\/]/).filter(Boolean).pop() ?? "";
    return v_flex().id("files-git").size_full().min_h(0).overflow_hidden().text_color(t.foreground).text_size(13)
      .when(!bare, (el) => el.rounded(10).bg(t.background).border_1().border_color(t.border))
      .child(h_flex().h(bare ? 32 : 42).flex_none().px(14).gap(8).items_center()
        .when(!bare, (el) => el.border_b(1).border_color(t.border))
        .when(Boolean(file), (el) => el
          .child(div().id("files-git-back").w(20).flex_none().cursor_pointer().text_color(t.muted).on_click((_e, cx) => { this.close(); cx.notify(); }).child("←"))
          .child(div().id("files-git-name").flex_1().min_w(0).truncate().font_medium().tooltip(file).child(nameOf(file)))
          .when(Boolean(mark), (el) => el.children(this.lines(mark, t)).child(div().flex_none().text_size(11).text_color(this.color(mark.letter, t)).child(WORDS[mark.letter]))))
        .when(!file, (el) => el
          .child(div().min_w(0).truncate().font_semibold().child(folder || "Files"))
          .child(h_flex().flex_1().min_w(0).when(Boolean(top), (el) => el.child(this.branch(top, t))))
          .child(this.segmented(t, "show", [["all", "All"], ["changed", total ? `Changed ${total}` : "Changed"]], this.changedOnly ? "changed" : "all",
            (value, cx) => { this.changedOnly = value === "changed"; cx.notify(); }))))
      .when(modes.length > 1, (el) => el.child(h_flex().h(36).flex_none().px(12).items_center().border_b(1).border_color(t.border)
        .child(this.segmented(t, "mode", modes.map((m) => [m, LABELS[m]]), this.mode, (mode, cx) => this.setMode(mode, cx)))))
      .child(file ? this.content(t) : v_flex().id(this.changedOnly ? "files-git-changed" : "files-git-tree").flex_1().min_h(0).overflow_y_scrollbar().p(6).children(this.list(t)));
  }
}
