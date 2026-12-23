// Who is waiting for an answer, and the layout edits that show one of them.
// No imports from "herdr" here: test/ runs this file with node.

export const BLOCK = "quick-answer"; // the layout block's id
export const TERMINAL = "quick-answer-terminal"; // the block it adds while an agent is open
export const LINE_PX = 30, MAX_LINES = 5;
export const HEIGHT = 320, MIN_HEIGHT = 120, MAX_HEIGHT = 900;

const KINDS = { permission: "wants permission", question: "has a question", auth: "needs a login" };

export const wants = (kind) => KINDS[kind] ?? "needs you";

// The terminals on screen in the main area: the shown tab's, or only its zoomed one.
export function onScreen(spaces, panes) {
  const tab = spaces.find((s) => s.active)?.tabs.find((t) => t.active)?.id;
  const here = panes.filter((p) => p.tab === tab);
  const zoomed = here.filter((p) => p.zoomed);
  return new Set((zoomed.length ? zoomed : here).map((p) => p.terminal).filter(Boolean));
}

// One agent as a line shows it. A sub-agent without a pane counts to its nearest ancestor's space.
export function describe(address, agents, terminals) {
  const agent = agents.find((a) => a.address === address);
  const terminal = terminals.find((t) => t.address === address);
  if (!agent && !terminal) return null;
  let home = agent;
  for (let at = terminal, seen = new Set(); !home && at?.parent && !seen.has(at.parent);) {
    const parent = at.parent;
    seen.add(parent);
    home = agents.find((a) => a.address === parent);
    at = terminals.find((t) => t.address === parent);
  }
  const report = terminal?.report ?? {};
  return {
    address,
    pane: agent?.pane ?? null,
    space: home?.space_name ?? "",
    // A terminal whose program set no title has its address there.
    name: [agent?.pane_name, terminal?.name, agent?.title, terminal?.title].find((n) => n && n !== address)
      ?? (agent?.program ?? terminal?.program)?.name ?? address,
    status: agent?.status ?? terminal?.status ?? null,
    kind: report.kind ?? null,
    message: report.msg || report.title || "",
    since: agent?.since ?? terminal?.status_ms ?? null,
    program: agent?.program ?? terminal?.program ?? null,
  };
}

// The agents waiting for an answer that you can't already see, the longest waiting first.
// `subagents` (parent address -> its OpenCode subagents, with the terminal of a tab opened on
// one as `viewer`): such a tab asks what its parent asks, so only the parent is listed.
export function waiting(agents, terminals, seen, subagents = {}) {
  const blocked = new Set([
    ...agents.filter((a) => a.status === "blocked").map((a) => a.address),
    ...terminals.filter((t) => t.status === "blocked" && (t.state ?? "live") === "live").map((t) => t.address),
  ]);
  const twice = new Set(Object.entries(subagents ?? {}).filter(([parent]) => blocked.has(parent))
    .flatMap(([, list]) => list.map((s) => s.viewer).filter(Boolean)));
  return [...blocked].filter((a) => !seen.has(a) && !twice.has(a)).map((a) => describe(a, agents, terminals)).filter(Boolean)
    .sort((a, b) => (a.since ?? Infinity) - (b.since ?? Infinity) || (a.address < b.address ? -1 : 1));
}

// The one after `current`, around the end; null when no other one waits.
export function nextOf(list, current) {
  const at = list.findIndex((a) => a.address === current);
  const next = list[(at + 1) % list.length];
  return next && next.address !== current ? next.address : null;
}

export function ago(since, now) {
  const minutes = Math.floor((now - since) / 60000);
  if (since === null || minutes < 1) return "now";
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h`;
}

export const listHeight = (lines) => (lines ? Math.min(lines, MAX_LINES) * LINE_PX + 1 : 1);

export function readHeight(value) {
  const px = Number(value);
  return value && Number.isFinite(px) ? Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, px)) : HEIGHT;
}

export function find(node, id) {
  if (!node || node.id === id) return node ?? null;
  for (const child of node.children ?? []) {
    const hit = find(child, id);
    if (hit) return hit;
  }
  return null;
}

export const openIn = (tree) => find(tree, TERMINAL)?.content?.terminal ?? null;

// A copy of the layout with `address` in the block under the lines, or without that block when
// it is null. Null when the layout has no quick-answer block, or nothing would change.
export function withTerminal(tree, address, height) {
  if (openIn(tree) === address) return null;
  const next = JSON.parse(JSON.stringify(tree));
  const parentOf = (node, id) => node.children?.some((c) => c.id === id) ? node
    : (node.children ?? []).reduce((hit, c) => hit ?? parentOf(c, id), null);
  const old = parentOf(next, TERMINAL);
  if (old) old.children = old.children.filter((c) => c.id !== TERMINAL);
  if (!address) return old ? next : null;
  const parent = parentOf(next, BLOCK);
  if (!parent) return null;
  parent.children.splice(parent.children.findIndex((c) => c.id === BLOCK) + 1, 0, {
    id: TERMINAL, type: "block", content: { terminal: address }, size: { px: readHeight(height) }, min: MIN_HEIGHT,
  });
  return next;
}
