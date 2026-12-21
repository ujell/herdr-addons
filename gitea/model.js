// Pure logic for the gitea mod — no Herdr imports, so plain node can test it.
// Remote-URL parsing, token extraction, Gitea API shapes, relative times.

/** One git remote URL -> { host, owner, repo }, or null when it isn't a repo URL.
 *  Handles scp-style SSH (git@host:owner/repo.git), ssh:// with an optional port,
 *  and http(s) with an optional port. */
export function parseRemoteUrl(url) {
  const s = String(url ?? "").trim();
  let host = "", path = "";
  const http = /^https?:\/\/([^\/?#]+)\/(.+)$/.exec(s);
  const ssh = /^ssh:\/\/(?:[^@\/]+@)?([^:\/]+)(?::\d+)?\/(.+)$/.exec(s);
  const scp = /^(?:[^@\/:]+@)?([^:\/]+):(.+)$/.exec(s);
  if (http) { host = http[1]; path = http[2]; }
  else if (ssh) { host = ssh[1]; path = ssh[2]; }
  else if (scp) { host = scp[1]; path = scp[2]; }
  else return null;
  const segs = path.replace(/\.git$/, "").replace(/\/+$/, "").split("/").filter(Boolean);
  if (segs.length < 2) return null;
  return { host: host.toLowerCase(), owner: segs[segs.length - 2], repo: segs[segs.length - 1] };
}

/** `git remote -v` output -> [{ name, url, host?, owner?, repo? }], fetch+push lines deduped. */
export function parseRemoteOutput(text) {
  const out = [];
  const seen = new Set();
  for (const line of String(text ?? "").split("\n")) {
    const m = /^\s*(\S+)\s+(\S+)(?:\s+\((fetch|push)\))?\s*$/.exec(line);
    if (!m) continue;
    const key = `${m[1]}\t${m[2]}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ name: m[1], url: m[2], ...parseRemoteUrl(m[2]) });
  }
  return out;
}

/** The remote to work with: origin when it is on a Gitea host, else the first Gitea one. */
export function pickGiteaRemote(remotes, isGiteaHost) {
  const ok = remotes.filter((r) => r.host && isGiteaHost(String(r.host).toLowerCase()));
  return ok.find((r) => r.name === "origin") ?? ok[0] ?? null;
}

/** GITEA_TOKEN from a secrets env file: `export GITEA_TOKEN=...` or `GITEA_TOKEN=...`, quotes optional. */
export function parseToken(text) {
  const m = /^[ \t]*(?:export[ \t]+)?GITEA_TOKEN[ \t]*=[ \t]*(.*)$/m.exec(String(text ?? ""));
  if (!m) return null;
  let v = m[1].trim();
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
  return v || null;
}

/** A Gitea API issue -> the shape the view draws. PRs come back from the same endpoint; they are filtered out by the caller. */
export function normalizeIssue(raw) {
  if (!raw) return null;
  return {
    index: raw.index ?? raw.number, // Gitea 1.27 names it "number"; older ones "index"
    title: raw.title ?? "",
    state: raw.state ?? "open",
    author: raw.user?.login ?? raw.user?.full_name ?? "",
    body: raw.body ?? "",
    labels: (raw.labels ?? []).map((l) => ({ name: l.name ?? "", color: l.color ?? "" })),
    created: raw.created_at ?? null,
    updated: raw.updated_at ?? null,
  };
}

/** A Gitea API comment -> { author, body, created }. The body field has been "content" and "body" across versions. */
export function normalizeComment(raw) {
  return {
    author: raw?.user?.login ?? "",
    body: raw?.body ?? raw?.content ?? "",
    created: raw?.created_at ?? null,
  };
}

/** An ISO timestamp -> "now", "5m", "3h", "2d", "4mo", "1y". */
export function ago(iso, now = Date.now()) {
  const t = Date.parse(iso ?? "");
  if (!Number.isFinite(t)) return "";
  const s = Math.max(0, Math.round((now - t) / 1000));
  if (s < 60) return "now";
  if (s < 3600) return `${Math.round(s / 60)}m`;
  if (s < 86400) return `${Math.round(s / 3600)}h`;
  if (s < 2592000) return `${Math.round(s / 86400)}d`;
  if (s < 31536000) return `${Math.round(s / 2592000)}mo`;
  return `${Math.round(s / 31536000)}y`;
}

/** A Gitea label color ("0088cc", "#0088cc", "fff") -> "#rrggbb", or null when it isn't one. */
export function hexColor(c) {
  const s = String(c ?? "").replace(/^#/, "").toLowerCase();
  if (/^[0-9a-f]{6}$/.test(s)) return `#${s}`;
  if (/^[0-9a-f]{3}$/.test(s)) return `#${s[0]}${s[0]}${s[1]}${s[1]}${s[2]}${s[2]}`;
  return null;
}

/** Readable ink (near-black or white) for text on a "#rrggbb" background. */
export function inkFor(hex) {
  const s = String(hex ?? "").replace(/^#/, "");
  if (!/^[0-9a-f]{6}$/i.test(s)) return null;
  const r = parseInt(s.slice(0, 2), 16), g = parseInt(s.slice(2, 4), 16), b = parseInt(s.slice(4, 6), 16);
  return 0.299 * r + 0.587 * g + 0.114 * b > 140 ? "#1b1b1b" : "#ffffff";
}

/** The open issue as chat-pasteable text: heading, meta line, body, comments. */
export function issueToChatText(repo, issue, comments = [], now = Date.now()) {
  if (!issue) return "";
  const meta = [
    issue.state,
    issue.author ? `by @${issue.author}` : null,
    issue.updated ? `updated ${ago(issue.updated, now)}` : null,
    issue.labels?.length ? `labels: ${issue.labels.map((l) => l.name).join(", ")}` : null,
  ].filter(Boolean).join(" · ");
  const out = [`### ${repo} #${issue.index} ${issue.title}`, meta, "", issue.body || "(no description)"];
  if (comments.length) {
    out.push("", `**Comments (${comments.length})**`, "");
    for (const c of comments) out.push(`@${c.author || "?"} (${ago(c.created, now)}):`, c.body || "", "");
  }
  return out.join("\n");
}
