// Gitea issues for the space you're in. The top-bar button reads the current
// space's git remotes; when one lives on a Gitea, a dialog lists that repo's
// open issues, and clicking one shows its details. Read-only by design:
// creating, commenting and closing issues is the gitea skill's job — agents do
// it with the same token, from ~/.config/mcp-secrets.env.
// Roles (props.role): "toggle", the tab-bar button; "list", the dialog.
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { spaces, focused, exec, theme, notify, readTextFile, openOverlay, closeOverlay, home, run, props as blockProps } from "herdr";
import { parseRemoteOutput, pickGiteaRemote, parseToken, normalizeIssue, normalizeComment, ago, hexColor, inkFor, issueToChatText } from "./model.js";

const POLL = 60000;
const stop = (_e, cx) => cx.stop_propagation();

// The Gitea hosts the person named in the button's props. The token goes only to
// these: a repo's remote alone must never decide where it is sent.
const allowedHosts = () => new Set((blockProps()?.hosts ?? []).map((h) => String(h).trim().toLowerCase()).filter(Boolean));

export default class Gitea extends View {
  init(_props, cx) {
    this.role = blockProps()?.role ?? "toggle";
    this.handle = cx.focus_handle();
    if (this.role === "toggle") return; // the button needs no setup
    this.repo = { host: blockProps()?.host, owner: blockProps()?.owner, repo: blockProps()?.repo };
    this.issues = null; // null while loading
    this.error = null;
    this.detail = null; // { index, issue, comments, error } while one is open
    this.handle.focus();
    this.refresh(cx);
    cx.timer.every(POLL, (cx) => this.refresh(cx));
  }

  render(cx) {
    const t = theme();
    if (this.role === "toggle") return this.toggleButton(t, cx);
    return this.dialog(t, cx);
  }

  // ---- the tab-bar button ----

  toggleButton(t, cx) {
    return h_flex().id("toggle-gitea").size_full().bg(t.chrome).items_center().pl(8).child(
      h_flex().h(26).px(10).gap(6).flex_none().items_center().rounded(6)
        .text_size(12).text_color(t.muted).cursor_pointer()
        .hover((s) => s.bg(t.hover)).active((s) => s.bg(t.selected))
        .on_mouse_down("left", stop)
        .on_click((_e, cx) => cx.spawn(async (cx) => { await this.openForCurrentSpace(cx); }))
        .child(svg("icons/git.svg").size(13))
        .child("Gitea"));
  }

  // Where the button leads: the shown space's folder -> its remotes -> a Gitea one.
  async openForCurrentSpace(cx) {
    // The folder you are actually working in: the focused terminal's cwd first,
    // the shown space's folder only when no terminal has focus.
    const sp = spaces().find((s) => s.active);
    const folder = String(focused()?.cwd || sp?.folder || "").trim();
    if (!folder) return notify({ title: "Gitea", body: "This space has no folder.", level: "info" });
    let remotes = [];
    try {
      const r = await exec("git", ["remote", "-v"], { cwd: folder, on: sp?.machine ?? null, timeout: 10000 });
      if (r.code === 0) remotes = parseRemoteOutput(r.stdout);
    } catch { /* not a repo, or the machine is unreachable */ }
    const hosts = allowedHosts();
    if (!hosts.size) return notify({ title: "Gitea", body: "No Gitea host set: add \"hosts\" to the Gitea button's props in your layout.", level: "info" });
    const pick = pickGiteaRemote(remotes, (h) => hosts.has(h));
    if (!pick) return notify({ title: "Gitea", body: `No remote on a configured Gitea host in this space (${folder}).`, level: "info" });
    openOverlay({ mod: "gitea", kind: "dialog", width: 780, height: 560, props: { role: "list", host: pick.host, owner: pick.owner, repo: pick.repo } });
  }

  // Requests go through curl, which uses the system trust store: the app's own fetch
  // client may not trust a private CA in front of a self-hosted Gitea.

  probeErr(host, msg) {
    try { localStorage.setItem("gitea.err", JSON.stringify({ host, msg, at: Date.now() })); } catch {}
  }

  async token() {
    try { return parseToken(await readTextFile(`${home()}/.config/mcp-secrets.env`)); } catch { return null; }
  }

  async api(path, token) {
    const args = ["-s", "-m", "20", "-w", "\n%{http_code}"];
    if (token) args.push("-H", `Authorization: token ${token}`);
    args.push(`https://${this.repo.host}/api/v1${path}`);
    const r = await exec("curl", args, { timeout: 25000 });
    if (r.code !== 0) throw new Error(`curl exit ${r.code}: ${String(r.stderr).trim().slice(0, 80)}`);
    const nl = r.stdout.lastIndexOf("\n");
    const code = Number(r.stdout.slice(nl + 1));
    if (!(code >= 200 && code < 300)) { const e = new Error(`HTTP ${code}`); e.status = code; throw e; }
    return JSON.parse(r.stdout.slice(0, nl) || "null");
  }

  friendly(e) {
    if (e?.status === 401) return "Gitea rejected the token — check GITEA_TOKEN in ~/.config/mcp-secrets.env.";
    if (e?.status === 404) return "Repo not found, or the token can't see it.";
    return String(e?.message ?? e);
  }

  // ---- the dialog ----

  close() {
    const o = blockProps()?.overlay;
    if (o) closeOverlay(o);
  }

  dialog(t, cx) {
    return v_flex().id("gitea-dialog").track_focus(this.handle)
      .on_key_down((e, cx) => {
        if (e.key !== "escape") return;
        if (this.detail) { this.detail = null; cx.notify(); } else this.close();
        cx.stop_propagation();
      })
      .size_full().text_size(13).text_color(t.foreground)
      .child(this.detail ? this.detailView(t, cx) : this.listView(t, cx));
  }

  listView(t, cx) {
    const p = this.repo;
    const issues = this.issues ?? [];
    return v_flex().flex_1().min_h(0).children([
      h_flex().h(46).flex_none().px(12).gap(8).items_center().border_b(1).border_color(t.border).children([
        v_flex().flex_1().min_w(0).children([
          div().truncate().text_size(14).font_semibold().child(`${p.owner}/${p.repo}`),
          div().truncate().text_size(11).text_color(t.muted).child(this.error ? "" : this.issues ? `${issues.length} open · ${p.host}` : "Loading…"),
        ]),
        this.smallButton(t, "Refresh", (cx) => this.refresh(cx)),
        this.smallButton(t, "Close", () => this.close()),
      ]),
      v_flex().flex_1().min_h(0).overflow_scroll().children(
        this.error ? [this.note(t, this.error)] : issues.length ? issues.map((i) => this.row(t, i, cx)) : [this.note(t, "No open issues.")],
      ),
    ]);
  }

  row(t, i, cx) {
    return h_flex().gap(8).items_center().px(12).py(7).cursor_pointer()
      .hover((s) => s.bg(t.hover)).active((s) => s.bg(t.selected))
      .on_mouse_down("left", stop)
      .on_click((_e, cx) => this.openDetail(i.index, cx))
      .children([
        div().size(8).flex_none().rounded_full().bg(i.state === "open" ? t.done : t.idle),
        div().flex_none().text_size(11).text_color(t.muted).child(`#${i.index}`),
        div().flex_1().min_w(0).truncate().child(i.title),
        ...this.chips(t, i.labels),
        div().flex_none().text_size(11).text_color(t.muted).child(ago(i.updated)),
      ]);
  }

  detailView(t, cx) {
    const d = this.detail;
    const i = d.issue;
    return v_flex().flex_1().min_h(0).children([
      h_flex().h(46).flex_none().px(12).gap(8).items_center().border_b(1).border_color(t.border).children([
        this.smallButton(t, "Back", (cx) => { this.detail = null; cx.notify(); }),
        this.smallButton(t, "Copy to chat", (cx) => this.copyToChat(cx)),
        v_flex().flex_1().min_w(0).children([
          div().truncate().text_size(14).font_semibold().child(i ? `#${i.index} ${i.title}` : d.error ?? "Loading…"),
          div().truncate().text_size(11).text_color(t.muted).child(i ? `${i.state} · ${i.author || "?"} · updated ${ago(i.updated)}` : ""),
        ]),
        this.smallButton(t, "Close", () => this.close()),
      ]),
      v_flex().flex_1().min_h(0).overflow_scroll().p(14).gap(10).children(this.detailBody(t, d)),
    ]);
  }

  detailBody(t, d) {
    if (d.error) return [this.note(t, d.error)];
    if (!d.issue) return [this.note(t, "Loading…")];
    const i = d.issue;
    const out = [
      h_flex().gap(4).flex_none().children(this.chips(t, i.labels)),
      div().text_size(13).child(i.body || "(no description)"),
    ];
    if (d.comments.length) {
      out.push(div().h(1).bg(t.border));
      out.push(div().text_size(11).text_color(t.muted).child(`${d.comments.length} comment${d.comments.length === 1 ? "" : "s"}`));
      for (const c of d.comments)
        out.push(v_flex().gap(2).children([
          h_flex().gap(6).items_center().children([
            div().text_size(11).font_semibold().child(c.author || "unknown"),
            div().text_size(11).text_color(t.muted).child(ago(c.created)),
          ]),
          div().text_size(12).child(c.body),
        ]));
    }
    return out;
  }

  // The open issue as text: clipboard, then pasted into the focused terminal —
  // the chat input when the chat is what has focus.
  copyToChat(cx) {
    const d = this.detail;
    if (!d?.issue) return;
    const text = issueToChatText(`${this.repo.owner}/${this.repo.repo}`, d.issue, d.comments);
    try { cx.write_to_clipboard(text); } catch (e) { this.probeErr("clipboard", String(e?.message ?? e)); }
    run("terminal.paste");
  }

  openDetail(index, cx) {
    this.detail = { index, issue: null, comments: [], error: null };
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const token = await this.token();
        const base = `/repos/${this.repo.owner}/${this.repo.repo}/issues/${index}`;
        const [issue, comments] = await Promise.all([
          this.api(base, token),
          this.api(`${base}/comments?limit=50`, token).catch(() => []),
        ]);
        this.detail = { index, issue: normalizeIssue(issue), comments: (Array.isArray(comments) ? comments : []).map(normalizeComment), error: null };
      } catch (e) { this.detail = { index, issue: null, comments: [], error: this.friendly(e) }; }
      cx.notify();
    });
  }

  refresh(cx) {
    cx.spawn(async (cx) => {
      try {
        const token = await this.token();
        if (!token) {
          this.error = "No GITEA_TOKEN — add `export GITEA_TOKEN=...` to ~/.config/mcp-secrets.env (create one in Gitea under Settings → Applications).";
          cx.notify();
          return;
        }
        const raw = await this.api(`/repos/${this.repo.owner}/${this.repo.repo}/issues?state=open&type=issues&limit=50`, token);
        this.issues = (Array.isArray(raw) ? raw : []).filter((i) => !i.pull_request).map(normalizeIssue);
        this.error = null;
      } catch (e) { this.error = this.friendly(e); }
      cx.notify();
    });
  }

  chips(t, labels) {
    return labels.slice(0, 4).map((l) => {
      const bg = hexColor(l.color);
      return div().flex_none().px(5).rounded(8).bg(bg ?? t.hover)
        .text_size(10).text_color(bg ? inkFor(bg) : t.muted).child(l.name);
    });
  }

  smallButton(t, label, onClick) {
    return h_flex().h(24).px(8).items_center().justify_center().rounded(6).flex_none().cursor_pointer()
      .text_size(11).text_color(t.muted)
      .hover((s) => s.bg(t.hover)).active((s) => s.bg(t.selected))
      .on_mouse_down("left", stop)
      .on_click((_e, cx) => onClick(cx))
      .child(label);
  }

  note(t, text) {
    return div().px(14).py(10).text_size(12).text_color(t.muted).child(text);
  }
}
