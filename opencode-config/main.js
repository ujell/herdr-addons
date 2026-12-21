// OpenCode Config edits the user config and Markdown agent files.
//
// The mcp block is shown read-only, and every save takes whatever is on disk
// for top-level keys this mod does not manage. Agents also live in their
// own files. Writes use compare-and-swap and keep best-effort backups.
import { View, div } from "gpui-kit";
import { v_flex, h_flex, Scrollbar, InputState, Input, EditorState, Editor } from "gpui-base";
import { home, readTextFile, writeTextFile, theme, props, closeOverlay, nextCommand, checking, spaces, panes, focused } from "herdr";
import { parseJsonc, serializeJsonc, renameKey, refKind, suggestEnvName, stamp, agentTemplate, spaceAncestors, isWindowsPath, joinPath, updateAgentMarkdown } from "./model.js";
import { splitFrontmatter, parseFrontmatter, serializeAgentFile, isValidAgentName, setPermissionRows, permissionRows, setFrontmatterField, frontmatterValue } from "./agent.js";
import { configHome, listMarkdown, moveToBackup } from "./platform.js";

const CFG_KEYS = ["providers", "permissions", "agents"];
const EFFECTS = ["allow", "deny", "ask"];
const JSON_H = 180;
const BODY_H = 220;

const backupDir = () => joinPath(home(), ".config/herdr-opencode-backups");
const filename = (path) => path.split(isWindowsPath(path) ? /[/\\]/ : "/").at(-1);

const SECTIONS = [
  { id: "providers", label: "Providers & models" },
  { id: "permissions", label: "Permissions" },
  { id: "agents", label: "Agents" },
  { id: "mcp", label: "MCP servers" },
];

export default class OpenCodeConfig extends View {
  init(_props, cx) {
    this.section = "providers";
    this.cfg = null; // { path, raw, value, comments, error }
    this.cfgBase = null; // snapshot of the managed subset, for the dirty check
    this.agents = []; // [{ name, path, raw, entries, body, error, baseValue, baseBody }]
    this.agentRows = {}; // agent name → permission rows (plain objects)
    this.providerSel = null;
    this.modelSel = null;
    this.agentSel = null;
    this.inlineAgentSel = null;
    this.spaceAgents = [];
    this.spaceAgentContext = null;
    this.spaceAgentSel = null;
    this.spaceAgentLoading = false;
    this.spaceDraft = null;
    this.inputs = new Map(); // id (JSON array) → { state, focused, shown }
    this.emptyRows = []; // stand-in while value.permissions doesn't exist yet
    this.notes = {}; // note key → text
    this.loaded = false;
    // Text boxes can only be made outside render, so the "new ..." boxes live
    // here; syncInputs keeps the rest of the boxes registered the same way.
    this.newProvider = this.ensureBox(JSON.stringify(["new", "provider"]), "text", "new-provider").state;
    this.newModel = this.ensureBox(JSON.stringify(["new", "model"]), "text", "new-model-id").state;
    this.newAgent = this.ensureBox(JSON.stringify(["new", "agent"]), "text", "new-agent").state;
    this.newInlineAgent = this.ensureBox(JSON.stringify(["new", "inline-agent"]), "text", "agent-id").state;
    this.handle = cx.focus_handle();
    this.handle.focus();
    if (checking()) return;
    cx.spawn(async (cx) => {
      await this.loadAll();
      cx.notify();
    });
    // Picks up edits made elsewhere while the dialog is open.
    cx.timer.every(4000, (cx) =>
      cx.spawn(async (cx) => {
        if (await this.poll()) cx.notify();
      }),
    );
    // Commands from keys.json / the palette: opencode-config.save, .reload, .close.
    cx.spawn(async (cx) => {
      for (;;) {
        const cmd = await nextCommand();
        await this.onCommand(cmd, cx);
        cx.notify();
      }
    });
  }

  async onCommand(cmd, cx) {
    const [name] = String(cmd ?? "").split(":");
    if (name === "save") {
      await this.saveCfg(cx);
      for (const a of this.agents) if (this.agentDirty(a)) await this.saveAgent(a, cx);
    } else if (name === "reload") {
      if (this.savingConfig) return;
      await this.loadAll();
      this.syncInputs();
    } else if (name === "goto") {
      const sec = String(cmd).split(":")[1];
      if (SECTIONS.some((s) => s.id === sec)) this.section = sec;
    } else if (name === "close") {
      this.close();
    }
  }

  close() {
    const overlay = props()?.overlay;
    if (overlay) closeOverlay(overlay);
  }

  // ---------------------------------------------------------------- loading

  async loadAll() {
    this.configDir = joinPath(await configHome(), "opencode");
    await this.loadCfg();
    await this.loadAgents();
    await this.loadSpaceAgents();
    this.syncInputs();
    this.loaded = true;
  }

  async readCfg() {
    const json = joinPath(this.configDir, "opencode.json");
    const jsonc = joinPath(this.configDir, "opencode.jsonc");
    const [plain, commented] = await Promise.all([json, jsonc].map(async (path) => {
      try {
        return { path, raw: await readTextFile(path), error: null };
      } catch (e) {
        return { path, raw: null, error: `Couldn't read ${path}: ${e?.message ?? e}` };
      }
    }));
    const both = plain.raw !== null && commented.raw !== null;
    const selected = this.configPreference === json && (both || plain.error)
      ? plain : commented.raw !== null || commented.error ? commented : plain;
    return { ...selected, both };
  }

  async loadCfg(file) {
    const { path, raw, error, both } = file ?? await this.readCfg();
    this.cfg = { path, raw, both, readError: error, error, value: {}, comments: new Map() };
    if (error) return;
    if (raw === null) {
      this.cfgBase = this.snapshot();
      return;
    }
    try {
      const { value, comments } = parseJsonc(raw);
      if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Expected a JSON object.");
      Object.assign(this.cfg, { value, comments });
      this.cfgBase = this.snapshot();
      const providers = value.providers;
      if (this.providerSel && (!providers || !(this.providerSel in providers))) this.providerSel = null;
      if (!this.providerSel && providers) this.providerSel = Object.keys(providers)[0] ?? null;
      const inlineAgents = value.agents && typeof value.agents === "object" && !Array.isArray(value.agents) ? value.agents : {};
      if (!this.inlineAgentSel || !(this.inlineAgentSel in inlineAgents)) this.inlineAgentSel = Object.keys(inlineAgents)[0] ?? null;
      this.checkModelSel();
    } catch (e) {
      this.cfg.error = `Couldn't parse ${path}: ${e?.message ?? e}`;
    }
  }

  checkModelSel() {
    const models = this.modelsOf(this.providerSel);
    if (this.modelSel && !(this.modelSel in models)) this.modelSel = null;
    if (!this.modelSel) this.modelSel = Object.keys(models)[0] ?? null;
  }

  modelsOf(pkey) {
    const p = this.cfg?.value?.providers?.[pkey];
    return p && typeof p.models === "object" && p.models !== null ? p.models : {};
  }

  async globalAgentPaths() {
    const byName = new Map();
    for (const folder of ["agent", "agents"]) {
      for (const path of await listMarkdown([joinPath(this.configDir, folder)])) {
        if (filename(path).toLowerCase().endsWith(".md")) byName.set(filename(path), path);
      }
    }
    return [...byName.values()];
  }

  async loadAgents(paths) {
    try {
      paths ??= await this.globalAgentPaths();
    } catch (e) {
      this.notes["agents"] = `Couldn't list global agents: ${e?.message ?? e}`;
      return;
    }
    const agents = [];
    for (const path of paths) {
      const name = filename(path).slice(0, -3);
      let raw = null;
      try {
        raw = await readTextFile(path);
      } catch {}
      if (raw === null) {
        agents.push({ name, path, raw: null, entries: [], body: "", error: "Couldn't read the file." });
        continue;
      }
      const split = splitFrontmatter(raw);
      if (!split.ok) {
        agents.push({ name, path, raw, entries: [], body: "", error: split.error });
        continue;
      }
      const parsed = parseFrontmatter(split.front);
      const a = {
        name,
        path,
        raw,
        entries: parsed.entries,
        body: split.body,
        error: parsed.ok ? null : parsed.error,
        baseValue: JSON.stringify(parsed.value),
        baseBody: split.body,
      };
      agents.push(a);
      this.agentRows[name] = permissionRows(a.entries);
    }
    this.agents = agents;
    if (!this.agentSel || !agents.some((a) => a.name === this.agentSel)) this.agentSel = agents[0]?.name ?? null;
  }

  activeSpaceContext() {
    const space = spaces().find((s) => s.active);
    if (!space) return null;
    const tab = space.tabs?.find((t) => t.active);
    const candidates = panes().filter((p) => p.tab === tab?.id && p.cwd);
    const focus = focused();
    const cwd = (focus?.space === space.id && focus.cwd) ||
      candidates.find((p) => p.focused)?.cwd || candidates[0]?.cwd || space.folder || "";
    return { id: space.id, name: space.name, machine: space.machine ?? null, cwd };
  }

  async loadSpaceAgents() {
    if (this.spaceAgentLoading) return false;
    const context = this.activeSpaceContext();
    const key = JSON.stringify(context);
    const contextChanged = key !== JSON.stringify(this.spaceAgentContext);
    if (contextChanged) {
      this.spaceAgentContext = context;
      this.spaceAgents = [];
      this.spaceAgentSel = null;
    }
    if (!context) return contextChanged;
    const ancestors = spaceAncestors(context.cwd);
    if (!ancestors.length) {
      this.notes["space-agents"] = "No supported absolute folder is available for this space.";
      return true;
    }
    this.spaceAgentLoading = true;
    const found = [];
    const errors = [];
    const on = { on: context.machine };
    const windows = isWindowsPath(context.cwd);
    const normalize = (p) => windows ? p.replaceAll("\\", "/").toLowerCase() : p;
    try {
      for (const dir of ancestors) {
        for (const rel of ["opencode.json", "opencode.jsonc", ".opencode/opencode.json", ".opencode/opencode.jsonc"]) {
          const path = joinPath(dir, rel);
          try {
            const raw = await readTextFile(path, on);
            if (raw === null) continue;
            const value = parseJsonc(raw).value;
            for (const field of ["agent", "agents"]) {
              const definitions = value?.[field];
              if (!definitions || typeof definitions !== "object" || Array.isArray(definitions)) continue;
              for (const [name, agent] of Object.entries(definitions)) {
                if (!agent || typeof agent !== "object" || Array.isArray(agent)) continue;
                found.push({ id: `${path}:${field}:${name}`, name, path, source: field, value: agent, raw });
              }
            }
          } catch (e) {
            errors.push(`Could not read ${path}: ${e?.message ?? e}`);
          }
        }
      }
      const folders = ancestors.flatMap((dir) =>
        [".opencode/agent", ".opencode/agents", ".opencode/mode", ".opencode/modes"].map((rel) => joinPath(dir, rel)));
      try {
        for (const path of await listMarkdown(folders, on, true)) {
          if (!path.toLowerCase().endsWith(".md")) continue;
          const folder = folders.find((f) => normalize(path).startsWith(normalize(joinPath(f, ""))));
          if (!folder) continue;
          try {
            const raw = await readTextFile(path, on);
            if (raw === null) continue;
            const split = splitFrontmatter(raw);
            const parsed = split.ok ? parseFrontmatter(split.front) : null;
            const name = path.slice(folder.length + 1, -3);
            found.push({
              id: path, name: windows ? name.replaceAll("\\", "/") : name, path, source: "file",
              value: parsed?.value ?? {}, body: split.ok ? split.body : "", raw,
              error: !split.ok ? split.error : parsed.ok ? null : parsed.error,
            });
          } catch (e) {
            errors.push(`Could not read ${path}: ${e?.message ?? e}`);
          }
        }
      } catch (e) {
        errors.push(`Could not scan space agent folders: ${e?.message ?? e}`);
      }
      if (JSON.stringify(this.activeSpaceContext()) !== key) return false;
      const changed = JSON.stringify(found) !== JSON.stringify(this.spaceAgents) ||
        (errors[0] ?? null) !== (this.notes["space-agents"] ?? null);
      this.spaceAgents = found;
      if (!found.some((a) => a.id === this.spaceAgentSel)) this.spaceAgentSel = found[0]?.id ?? null;
      if (errors.length) this.notes["space-agents"] = errors[0];
      else delete this.notes["space-agents"];
      return contextChanged || changed;
    } finally {
      this.spaceAgentLoading = false;
    }
  }

  // The live permissions rows for the opencode.json side; [] until they exist.
  permRows() {
    const v = this.cfg?.value;
    return v && Array.isArray(v.permissions) ? v.permissions : this.emptyRows;
  }

  agent(name) {
    return this.agents.find((a) => a.name === name) ?? null;
  }

  startSpaceEdit(agent, cx) {
    if (!agent || agent.error || !this.spaceAgentContext) return;
    if (this.spaceDraft && this.spaceDraft.id !== agent.id) {
      this.notes["space-edit"] = "Save or discard the current space edit before selecting another agent.";
      cx.notify();
      return;
    }
    if (!this.spaceDraft) {
      const value = JSON.parse(JSON.stringify(agent.value));
      const systemKey = agent.source === "agent" ? "prompt" : "system";
      this.spaceDraft = {
        ...agent, value, originalValue: JSON.stringify(value), originalBody: agent.body ?? "",
        body: agent.source === "file" ? agent.body ?? "" : (typeof value[systemKey] === "string" ? value[systemKey] : ""),
        systemKey, context: JSON.stringify(this.spaceAgentContext),
      };
    }
    this.spaceAgentSel = agent.id;
    delete this.notes["space-edit"];
    this.syncInputs();
    cx.notify();
  }

  discardSpaceEdit(cx) {
    this.spaceDraft = null;
    delete this.notes["space-edit"];
    this.syncInputs();
    cx.notify();
  }

  async saveSpaceEdit(cx) {
    const d = this.spaceDraft;
    if (!d) return;
    if (d.context !== JSON.stringify(this.activeSpaceContext())) {
      this.notes["space-edit"] = "The active space or folder changed. Return to the original space to save, or discard the edit.";
      cx.notify();
      return;
    }
    if (this.spaceAgentContext?.machine) {
      this.notes["space-edit"] = "Remote space editing is unavailable: Herdr cannot safely write files on another machine.";
      cx.notify();
      return;
    }
    try {
      let text;
      if (d.source === "file") {
        const old = JSON.parse(d.originalValue);
        const changes = {};
        for (const field of ["description", "mode", "model"]) {
          if (d.value[field] !== old[field]) changes[field] = d.value[field] ?? "";
        }
        text = updateAgentMarkdown(d.raw, changes, d.body === d.originalBody ? undefined : d.body);
      } else {
        const parsed = parseJsonc(d.raw);
        const definitions = parsed.value[d.source];
        if (!definitions || !Object.hasOwn(definitions, d.name)) throw new Error("The agent no longer exists in its config.");
        const updated = { ...d.value };
        const original = JSON.parse(d.originalValue);
        if (d.body !== (typeof original[d.systemKey] === "string" ? original[d.systemKey] : "")) {
          if (d.body) updated[d.systemKey] = d.body;
          else delete updated[d.systemKey];
        }
        definitions[d.name] = updated;
        text = serializeJsonc(parsed.value, parsed.comments, d.raw);
      }
      const current = await readTextFile(d.path);
      if (current !== d.raw) throw new Error("The file changed on disk. Discard this edit and reload before trying again.");
      await this.keepBackup(d.path, current);
      await writeTextFile(d.path, text, d.raw);
      this.spaceDraft = null;
      delete this.notes["space-edit"];
      this.notes["space-edit-saved"] = `Saved ${d.path}.`;
      await this.loadSpaceAgents();
      this.syncInputs();
    } catch (e) {
      this.notes["space-edit"] = `Couldn't save: ${e?.message ?? e}`;
    }
    cx.notify();
  }

  agentDirty(a) {
    if (!a || a.error) return false;
    return JSON.stringify(frontmatterValue(a.entries)) !== a.baseValue || a.body !== a.baseBody;
  }

  anyAgentDirty() {
    return this.agents.some((a) => this.agentDirty(a));
  }

  // ------------------------------------------------------------- dirty checks

  snapshot() {
    const v = this.cfg?.value ?? {};
    const out = {};
    for (const k of CFG_KEYS) if (k in v) out[k] = v[k];
    return JSON.stringify(out);
  }

  cfgDirty() {
    return Boolean(this.cfg) && !this.cfg.error && this.snapshot() !== this.cfgBase;
  }

  // ------------------------------------------------------------- input plumbing

  // Text boxes are made here — from init, the load task or a click — never in render.
  ensureBox(id, kind, placeholder) {
    if (this.inputs.has(id)) return this.inputs.get(id);
    const t = theme();
    const state =
      kind === "json"
        ? EditorState.new({
            language: "json",
            value: "",
            line_numbers: false,
            folding: false,
            soft_wrap: true,
            syntax: { string: t.ansi2, number: t.ansi1, constant: t.ansi6, boolean: t.ansi6 },
          })
        : kind === "markdown"
          ? EditorState.new({ language: "markdown", value: "", line_numbers: false, folding: false, soft_wrap: true })
          : InputState.new({ placeholder: placeholder ?? "" });
    const box = { state, focused: false, shown: null, kind };
    const doCommit = (_e, cx) => this.commitText(id, cx);
    state.on("focus", (_e, cx) => {
      box.focused = true;
      cx.notify();
    });
    state.on("blur", (_e, cx) => {
      box.focused = false;
      doCommit(_e, cx);
    });
    state.on("submit", (_e, cx) => doCommit(_e, cx));
    this.inputs.set(id, box);
    return box;
  }

  // A box's text follows the file while nobody is typing in it.
  follow(id, box, expected) {
    if (box.focused || box.shown === expected) return;
    box.state.set_value(expected);
    box.shown = expected;
  }

  commitText(id, cx) {
    const box = this.inputs.get(id);
    if (!box) return;
    const typed = box.state.value();
    if (box.shown === typed) return; // nothing changed
    this.applyEdit(JSON.parse(id), typed, cx);
    cx.notify();
  }

  // One edit, addressed by its id array. Everything mutates the loaded state;
  // the disk is only touched on Save.
  applyEdit(id, text, cx) {
    const [kind, ...rest] = id;
    const note = (key, msg) => {
      this.notes[key] = msg;
    };
    if (kind === "inline-agent") {
      const [name, field] = rest;
      const agent = this.cfg?.value?.agents?.[name];
      if (!agent || typeof agent !== "object" || Array.isArray(agent)) return;
      if (text === "") delete agent[field];
      else agent[field] = text;
      delete this.notes["inline-agents"];
      return;
    }
    if (kind === "inline-perm") {
      const [name, index, field] = rest;
      const row = this.cfg?.value?.agents?.[name]?.permissions?.[Number(index)];
      if (row && typeof row === "object") row[field] = text;
      return;
    }
    if (kind === "space-field") {
      const field = rest[0];
      const d = this.spaceDraft;
      if (!d) return;
      if (field === "body") d.body = text;
      else if (text === "") delete d.value[field];
      else d.value[field] = text;
      return;
    }
    if (kind === "space-perm") {
      const [index, field] = rest;
      const row = this.spaceDraft?.value?.permissions?.[Number(index)];
      if (row && typeof row === "object") row[field] = text;
      return;
    }
    if (kind === "pkey") {
      // Rename a provider's key.
      const oldKey = rest[0];
      const newKey = String(text ?? "").trim();
      const providers = this.cfg?.value?.providers;
      if (!providers || !(oldKey in providers)) return;
      if (!newKey || newKey === oldKey) return;
      if (newKey in providers) return note("cfg", `Provider "${newKey}" already exists.`);
      renameKey(providers, oldKey, newKey);
      if (this.providerSel === oldKey) this.providerSel = newKey;
      delete this.notes["cfg"];
      this.syncInputs();
      return;
    }
    if (kind === "mkey") {
      const [pkey, oldId] = rest;
      const newId = String(text ?? "").trim();
      const models = this.modelsOf(pkey);
      if (!(oldId in models)) return;
      if (!newId || newId === oldId) return;
      if (newId in models) return note("cfg", `Model "${newId}" already exists under ${pkey}.`);
      renameKey(models, oldId, newId);
      if (this.modelSel === oldId) this.modelSel = newId;
      delete this.notes["cfg"];
      this.syncInputs();
      return;
    }
    if (kind === "p") {
      const [pkey, what, a, b] = rest;
      const providers = this.cfg?.value?.providers;
      if (!providers || !(pkey in providers)) return;
      if (what === "top") {
        this.setInto(providers[pkey], [a], text === "" ? undefined : text);
        this.checkShape();
        this.syncInputs();
      } else if (what === "settings") {
        if (!providers[pkey].settings || typeof providers[pkey].settings !== "object") providers[pkey].settings = {};
        this.setInto(providers[pkey].settings, [a], text === "" ? undefined : text);
        this.checkShape();
        this.syncInputs();
      } else if (what === "settings-json") {
        if (!providers[pkey].settings || typeof providers[pkey].settings !== "object") providers[pkey].settings = {};
        this.setJson(providers[pkey].settings, [a], text, JSON.stringify(id));
      }
      return;
    }
    if (kind === "m") {
      const [pkey, mid, what] = rest;
      const models = this.modelsOf(pkey);
      if (!(mid in models)) return;
      const model = models[mid];
      if (what === "name") {
        // The model id is the object key; "name" is a field inside it.
        if (text === "") delete model.name;
        else model.name = text;
      } else if (what === "rest") {
        this.setJsonModel(pkey, mid, text);
      }
      return;
    }
    if (kind === "perm") {
      const [scope, iStr, field] = rest;
      const i = Number(iStr);
      if (scope === "cfg") {
        const rows = this.permRows();
        if (!rows[i]) return;
        rows[i][field] = text;
        this.syncInputs();
      } else {
        const a = this.agent(scope);
        const rows = this.agentRows[scope];
        if (!a || !rows?.[i]) return;
        rows[i][field] = text;
        setPermissionRows(a.entries, rows);
        this.syncInputs();
      }
      delete this.notes["cfg"];
      delete this.notes["agents"];
      return;
    }
    if (kind === "a") {
      const [name, what] = rest;
      const a = this.agent(name);
      if (!a || a.error) return;
      if (what === "body") {
        a.body = text;
      } else {
        setFrontmatterField(a.entries, what, text);
      }
      delete this.notes["agents"];
      return;
    }
  }

  // Sets or removes a value inside an object, making containers on the way.
  setInto(obj, keys, value) {
    if (!keys.length) return;
    let at = obj;
    for (const k of keys.slice(0, -1)) {
      if (at[k] === undefined || at[k] === null || typeof at[k] !== "object") at[k] = {};
      at = at[k];
    }
    const last = keys.at(-1);
    if (value === undefined) delete at[last];
    else at[last] = value;
  }

  // A JSON box's commit: parse, then replace the node's contents.
  setJson(obj, keys, text, id) {
    let parsed;
    try {
      parsed = text.trim() ? JSON.parse(text) : undefined;
    } catch (e) {
      this.notes[`id:${id}`] = `Not valid JSON: ${e?.message ?? e}`;
      return;
    }
    delete this.notes[`id:${id}`];
    if (parsed === undefined) delete obj[keys.at(-1)];
    else obj[keys.at(-1)] = parsed;
    this.checkShape();
    this.syncInputs();
  }

  // The model's "everything but name" box: parse, then make the model match.
  setJsonModel(pkey, mid, text, cx) {
    const models = this.modelsOf(pkey);
    if (!(mid in models)) return;
    let parsed;
    try {
      parsed = text.trim() ? JSON.parse(text) : {};
    } catch (e) {
      this.notes[`id:${JSON.stringify(["m", pkey, mid, "rest"])}`] = `Not valid JSON: ${e?.message ?? e}`;
      return;
    }
    const model = models[mid];
    for (const k of Object.keys(model)) if (k !== "name" && !(k in parsed)) delete model[k];
    Object.assign(model, parsed);
    delete this.notes[`id:${JSON.stringify(["m", pkey, mid, "rest"])}`];
    this.syncInputs();
  }

  // Keep selections and shapes sane after structural edits.
  checkShape() {
    const v = this.cfg?.value;
    if (v && v.providers && !this.providerSel) this.providerSel = Object.keys(v.providers)[0] ?? null;
    this.checkModelSel();
  }

  // ------------------------------------------------------------- saving

  async keepBackup(path, content) {
    if (content === null || content === undefined) return;
    const to = joinPath(backupDir(), `${filename(path)}.${stamp()}`);
    try {
      await writeTextFile(to, content, null);
    } catch {}
  }

  // Compare-and-swap write of the selected config: managed keys come from the edited
  // state, everything else (mcp and friends) from whatever is on disk now.
  async saveCfg(cx) {
    if (!this.cfgDirty() || this.savingConfig) return;
    this.savingConfig = true;
    try {
      await this.writeCfg();
    } finally {
      this.savingConfig = false;
      this.syncInputs();
      cx.notify();
    }
  }

  async writeCfg() {
    const cfg = this.cfg;
    let failed = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      const current = await this.readCfg();
      if (current.error || current.path !== cfg.path || (current.raw === null && cfg.raw !== null)) {
        failed = current.error || "The config file changed location or was removed. Reload before saving.";
        break;
      }
      const cur = current.raw;
      let curValue = {};
      let curComments = new Map();
      if (cur !== null) {
        try {
          const p = parseJsonc(cur);
          if (!p.value || typeof p.value !== "object" || Array.isArray(p.value)) throw new Error("Expected a JSON object.");
          curValue = p.value;
          curComments = p.comments;
        } catch {
          failed = "The file on disk no longer parses; fix it by hand, then save again.";
          break;
        }
      }
      const merged = { ...curValue };
      for (const k of CFG_KEYS) {
        if (k in cfg.value) merged[k] = cfg.value[k];
        else delete merged[k];
      }
      const comments = new Map();
      for (const [k, v] of curComments) {
        const seg = JSON.parse(k)[0];
        if (!CFG_KEYS.includes(seg)) comments.set(k, v);
      }
      for (const [k, v] of cfg.comments) {
        if (CFG_KEYS.includes(JSON.parse(k)[0])) comments.set(k, v);
      }
      const savedSnapshot = this.snapshot();
      const text = serializeJsonc(merged, comments, cur ?? "");
      try {
        await writeTextFile(cfg.path, text, cur);
        cfg.raw = text;
        cfg.both = current.both;
        this.cfgBase = savedSnapshot;
        await this.keepBackup(cfg.path, cur);
        failed = null;
        break;
      } catch (e) {
        failed = e?.message ?? String(e);
      }
    }
    if (failed) this.notes["cfg-save"] = `Couldn't save: ${failed}`;
    else {
      delete this.notes["cfg-save"];
      delete this.notes["cfg-stale"];
      this.notes["cfg-saved"] = `Saved ${cfg.path} — opencode reloads it on save. Backups: ${backupDir()}`;
    }
  }

  async saveAgent(a, cx) {
    if (!a) return;
    let failed = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      const cur = await readTextFile(a.path);
      const text = serializeAgentFile(a.entries, a.body);
      try {
        await writeTextFile(a.path, text, cur);
        await this.keepBackup(a.path, cur);
        a.raw = text;
        const parsed = parseFrontmatter(splitFrontmatter(text).front);
        a.baseValue = JSON.stringify(parsed.value);
        a.baseBody = splitFrontmatter(text).body;
        a.error = parsed.ok ? null : parsed.error;
        failed = null;
        break;
      } catch (e) {
        failed = e?.message ?? String(e);
      }
    }
    if (failed) this.notes["agents-save"] = `Couldn't save ${a.name}: ${failed}`;
    else {
      delete this.notes["agents-save"];
      this.notes["agents-saved"] = `Saved agent "${a.name}". Previous content: ${backupDir()}/`;
    }
    this.syncInputs();
    cx.notify();
  }

  async createAgent(cx) {
    const name = this.newAgent.state.value().trim();
    if (/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])$/.test(name)) {
      this.notes["agents"] = `"${name}" is a reserved filename on Windows. Choose another name.`;
      cx.notify();
      return;
    }
    if (!isValidAgentName(name)) {
      this.notes["agents"] = "Agent names are lowercase letters, numbers and dashes, starting with one.";
      cx.notify();
      return;
    }
    if (!this.configDir) return;
    const path = joinPath(this.configDir, `agents/${name}.md`);
    try {
      const folders = ["agent", "agents"];
      const existing = await Promise.all(folders.map((folder) =>
        readTextFile(joinPath(this.configDir, `${folder}/${name}.md`))));
      if (existing.some((raw) => raw !== null)) throw new Error(`Agent "${name}" already exists.`);
      await writeTextFile(path, agentTemplate(name), null);
      this.newAgent.state.set_value("");
      await this.loadAgents();
      this.agentSel = name;
      delete this.notes["agents"];
      this.notes["agents-saved"] = `Created ${path}.`;
    } catch (e) {
      this.notes["agents"] = `Couldn't create the agent: ${e?.message ?? e}`;
    }
    this.syncInputs();
    cx.notify();
  }

  async deleteAgent(a, cx) {
    if (!a) return;
    try {
      const dir = backupDir();
      const to = joinPath(dir, `deleted-agent-${a.name}.${stamp()}.md`);
      await moveToBackup(a.path, dir, to);
      await this.loadAgents();
      delete this.notes["agents"];
      this.notes["agents-saved"] = `Moved ${a.name} to ${to}.`;
    } catch (e) {
      this.notes["agents"] = `Couldn't delete the agent: ${e?.message ?? e}`;
    }
    this.syncInputs();
    cx.notify();
  }

  addProvider(cx) {
    const key = this.newProvider.state.value().trim();
    if (!this.cfg || this.cfg.error) return;
    if (!this.cfg.value.providers || typeof this.cfg.value.providers !== "object") this.cfg.value.providers = {};
    if (!key) {
      this.notes["cfg"] = "Type a provider key first.";
    } else if (key in this.cfg.value.providers) {
      this.notes["cfg"] = `Provider "${key}" already exists.`;
    } else {
      this.cfg.value.providers[key] = {};
      this.providerSel = key;
      this.newProvider.state.set_value("");
      delete this.notes["cfg"];
    }
    this.syncInputs();
    cx.notify();
  }

  addModel(cx) {
    const id = this.newModel.state.value().trim();
    if (!this.providerSel) return;
    const models = this.cfg.value.providers[this.providerSel].models;
    if (!models || typeof models !== "object") this.cfg.value.providers[this.providerSel].models = {};
    if (!id) {
      this.notes["cfg"] = "Type a model id first.";
    } else if (id in this.cfg.value.providers[this.providerSel].models) {
      this.notes["cfg"] = `Model "${id}" already exists under ${this.providerSel}.`;
    } else {
      this.cfg.value.providers[this.providerSel].models[id] = {};
      this.modelSel = id;
      this.newModel.state.set_value("");
      delete this.notes["cfg"];
    }
    this.syncInputs();
    cx.notify();
  }

  removeProvider(key, cx) {
    if (!this.cfg?.value?.providers || !(key in this.cfg.value.providers)) return;
    delete this.cfg.value.providers[key];
    if (this.providerSel === key) this.providerSel = Object.keys(this.cfg.value.providers)[0] ?? null;
    this.modelSel = null;
    this.syncInputs();
    cx.notify();
  }

  removeModel(pkey, mid, cx) {
    const models = this.modelsOf(pkey);
    if (!(mid in models)) return;
    delete models[mid];
    if (this.modelSel === mid) this.modelSel = Object.keys(models)[0] ?? null;
    this.syncInputs();
    cx.notify();
  }

  addInlineAgent(cx) {
    if (!this.cfg || this.cfg.error) return;
    const name = this.newInlineAgent.value().trim();
    const agents = this.cfg.value.agents;
    if (!isValidAgentName(name)) {
      this.notes["inline-agents"] = "Use a lowercase agent ID with letters, numbers, and hyphens.";
    } else if (agents !== undefined && (!agents || typeof agents !== "object" || Array.isArray(agents))) {
      this.notes["inline-agents"] = "The agents section is not an object and cannot be edited here.";
    } else if (agents && Object.hasOwn(agents, name)) {
      this.notes["inline-agents"] = `Agent "${name}" already exists in the config.`;
    } else {
      if (!agents) this.cfg.value.agents = {};
      this.cfg.value.agents[name] = {};
      this.inlineAgentSel = name;
      this.newInlineAgent.set_value("");
      delete this.notes["inline-agents"];
    }
    this.syncInputs();
    cx.notify();
  }

  removeInlineAgent(name, cx) {
    const agents = this.cfg?.value?.agents;
    if (!agents || !Object.hasOwn(agents, name)) return;
    delete agents[name];
    this.inlineAgentSel = Object.keys(agents)[0] ?? null;
    this.syncInputs();
    cx.notify();
  }

  editInlinePermission(name, operation, index, cx) {
    const agent = this.cfg?.value?.agents?.[name];
    if (!agent || typeof agent !== "object" || Array.isArray(agent)) return;
    if (agent.permissions === undefined && operation === "add") agent.permissions = [];
    const rows = agent.permissions;
    if (!Array.isArray(rows)) return;
    if (operation === "add") rows.push({ action: "", resource: "*", effect: "allow" });
    else if (operation === "remove") rows.splice(index, 1);
    else {
      const target = index + (operation === "up" ? -1 : 1);
      if (target < 0 || target >= rows.length) return;
      [rows[index], rows[target]] = [rows[target], rows[index]];
    }
    this.syncInputs();
    cx.notify();
  }

  editSpacePermission(operation, index, cx) {
    const d = this.spaceDraft;
    if (!d || d.source !== "agents") return;
    if (d.value.permissions === undefined && operation === "add") d.value.permissions = [];
    const rows = d.value.permissions;
    if (!Array.isArray(rows)) return;
    if (operation === "add") rows.push({ action: "", resource: "*", effect: "allow" });
    else if (operation === "remove") rows.splice(index, 1);
    else {
      const target = index + (operation === "up" ? -1 : 1);
      if (target < 0 || target >= rows.length) return;
      [rows[index], rows[target]] = [rows[target], rows[index]];
    }
    this.syncInputs();
    cx.notify();
  }

  addPermRow(scope, cx) {
    if (scope === "cfg") {
      if (!this.cfg) return;
      if (!Array.isArray(this.cfg.value.permissions)) this.cfg.value.permissions = [];
      this.cfg.value.permissions.push({ action: "", resource: "", effect: "allow" });
    } else {
      const a = this.agent(scope);
      if (!a) return;
      if (!this.agentRows[scope]) this.agentRows[scope] = [];
      this.agentRows[scope].push({ action: "", resource: "", effect: "allow" });
      setPermissionRows(a.entries, this.agentRows[scope]);
    }
    this.syncInputs();
    cx.notify();
  }

  movePermRow(scope, i, by, cx) {
    const rows = scope === "cfg" ? this.permRows() : this.agentRows[scope];
    if (!rows) return;
    const j = i + by;
    if (j < 0 || j >= rows.length) return;
    const [row] = rows.splice(i, 1);
    rows.splice(j, 0, row);
    if (scope !== "cfg") setPermissionRows(this.agent(scope).entries, rows);
    this.syncInputs();
    cx.notify();
  }

  removePermRow(scope, i, cx) {
    const rows = scope === "cfg" ? this.permRows() : this.agentRows[scope];
    if (!rows || !rows[i]) return;
    rows.splice(i, 1);
    if (scope !== "cfg") setPermissionRows(this.agent(scope).entries, rows);
    this.syncInputs();
    cx.notify();
  }

  // ---------------------------------------------------------------- polling

  // Returns whether anything changed that the UI should re-render for.
  async poll() {
    if (!this.loaded) return false;
    let changed = false;
    try {
      const file = await this.readCfg();
      if (!this.savingConfig && (file.path !== this.cfg?.path || file.raw !== this.cfg?.raw ||
          file.both !== this.cfg?.both || file.error !== this.cfg?.readError)) {
        if (!this.cfgDirty()) {
          await this.loadCfg(file);
          this.syncInputs();
          delete this.notes["cfg-stale"];
          changed = true;
        } else if (!this.notes["cfg-stale"]) {
          this.notes["cfg-stale"] = "The config changed on disk while you had unsaved edits. Save merges into the same file if it is still selected; Reload discards your edits.";
          changed = true;
        }
      } else if (this.notes["cfg-stale"]) {
        delete this.notes["cfg-stale"];
        changed = true;
      }
    } catch {}
    // Agents: same idea, per file plus the directory listing.
    try {
      const paths = await this.globalAgentPaths();
      const known = new Set(this.agents.map((a) => a.path));
      const structureChanged = paths.length !== this.agents.length || paths.some((path) => !known.has(path));
      if (structureChanged && !this.anyAgentDirty()) {
        await this.loadAgents(paths);
        this.syncInputs();
        changed = true;
      } else if (structureChanged) {
        if (!this.notes["agents-stale"]) {
          this.notes["agents-stale"] = "The agent folder changed while you had unsaved edits.";
          changed = true;
        }
      } else if (!this.agents.some((a) => a.error)) {
        // Content check only when nothing is dirty anywhere.
        if (!this.anyAgentDirty()) {
          for (const a of this.agents) {
            const raw = await readTextFile(a.path);
            if ((raw ?? null) !== a.raw) {
              await this.loadAgents(paths);
              this.syncInputs();
              changed = true;
              break;
            }
          }
        }
      }
    } catch {}
    try { if (await this.loadSpaceAgents()) changed = true; } catch {}
    return changed;
  }

  // ------------------------------------------------------------- input sync

  // Makes the text boxes for everything currently on screen. Structural edits
  // call this; render only reads from it.
  syncInputs() {
    const want = [];
    if (this.spaceDraft) {
      for (const field of ["description", "mode", "model"]) {
        const value = this.spaceDraft.value[field];
        if (value === undefined || typeof value === "string") want.push(JSON.stringify(["space-field", field]));
      }
      const d = this.spaceDraft;
      if (d.source === "file" || d.value[d.systemKey] === undefined || typeof d.value[d.systemKey] === "string") {
        want.push(JSON.stringify(["space-field", "body"]));
      }
      if (d.source === "agents" && Array.isArray(d.value.permissions)) d.value.permissions.forEach((row, i) => {
        if (!row || typeof row !== "object" || Array.isArray(row)) return;
        for (const field of ["action", "resource", "effect"]) want.push(JSON.stringify(["space-perm", String(i), field]));
      });
    }
    const inlineAgents = this.cfg?.value?.agents;
    if (inlineAgents && typeof inlineAgents === "object" && !Array.isArray(inlineAgents)) {
      for (const [name, agent] of Object.entries(inlineAgents)) {
        if (!agent || typeof agent !== "object" || Array.isArray(agent)) continue;
        for (const field of ["description", "mode", "model", "system"]) {
          if (agent[field] === undefined || typeof agent[field] === "string") want.push(JSON.stringify(["inline-agent", name, field]));
        }
        if (Array.isArray(agent.permissions)) agent.permissions.forEach((row, i) => {
          if (!row || typeof row !== "object" || Array.isArray(row)) return;
          for (const field of ["action", "resource", "effect"]) want.push(JSON.stringify(["inline-perm", name, String(i), field]));
        });
      }
    }
    const providers = this.cfg?.value?.providers ?? {};
    for (const pkey of Object.keys(providers)) {
      want.push(JSON.stringify(["pkey", pkey]));
      const p = providers[pkey] ?? {};
      if ("package" in p) want.push(JSON.stringify(["p", pkey, "top", "package"]));
      if ("name" in p) want.push(JSON.stringify(["p", pkey, "top", "name"]));
      if (p.settings && typeof p.settings === "object") {
        for (const skey of Object.keys(p.settings)) {
          const v = p.settings[skey];
          want.push(JSON.stringify(["p", pkey, typeof v === "object" ? "settings-json" : "settings", skey]));
        }
      }
      if (p.models && typeof p.models === "object") {
        for (const mid of Object.keys(p.models)) {
          want.push(JSON.stringify(["mkey", pkey, mid]));
          const m = p.models[mid] ?? {};
          if ("name" in m) want.push(JSON.stringify(["m", pkey, mid, "name"]));
          want.push(JSON.stringify(["m", pkey, mid, "rest"]));
        }
      }
    }
    // The selected provider/model get their boxes even when the keys don't exist
    // yet — typing one creates it.
    if (this.providerSel && this.providerSel in providers) {
      want.push(JSON.stringify(["p", this.providerSel, "top", "package"]));
      want.push(JSON.stringify(["p", this.providerSel, "top", "name"]));
      const models = this.modelsOf(this.providerSel);
      if (this.modelSel && this.modelSel in models) {
        want.push(JSON.stringify(["m", this.providerSel, this.modelSel, "name"]));
        want.push(JSON.stringify(["m", this.providerSel, this.modelSel, "rest"]));
      }
    }
    const rows = this.permRows();
    rows.forEach((_row, i) => {
      want.push(JSON.stringify(["perm", "cfg", String(i), "action"]));
      want.push(JSON.stringify(["perm", "cfg", String(i), "resource"]));
      const effect = rows[i]?.effect;
      if (effect !== undefined && !["allow", "deny", "ask"].includes(String(effect))) want.push(JSON.stringify(["perm", "cfg", String(i), "effect"]));
    });
    for (const a of this.agents) {
      if (a.error) continue;
      for (const e of a.entries) {
        if (e.kind === "scalar" && e.key !== "permissions") want.push(JSON.stringify(["a", a.name, e.key]));
      }
      // The selected agent gets its standard fields even when absent.
      if (a.name === this.agentSel) {
        for (const f of ["description", "mode", "model"]) want.push(JSON.stringify(["a", a.name, f]));
      }
      want.push(JSON.stringify(["a", a.name, "body"]));
      const arows = this.agentRows[a.name] ?? [];
      arows.forEach((_row, i) => {
        want.push(JSON.stringify(["perm", a.name, String(i), "action"]));
        want.push(JSON.stringify(["perm", a.name, String(i), "resource"]));
        const effect = arows[i]?.effect;
        if (effect !== undefined && !["allow", "deny", "ask"].includes(String(effect))) want.push(JSON.stringify(["perm", a.name, String(i), "effect"]));
      });
    }
    // Drop boxes nothing points at any more.
    const keep = new Set(want);
    for (const id of [...this.inputs.keys()]) {
      if (!keep.has(id) && !id.startsWith('["new"')) this.inputs.delete(id);
    }
    for (const id of want) {
      const parts = JSON.parse(id);
      const kind =
        parts[0] === "m" && parts[3] === "rest"
          ? "json"
          : parts[0] === "p" && parts[2] === "settings-json"
            ? "json"
            : (parts[0] === "a" && parts[2] === "body") || (parts[0] === "inline-agent" && parts[2] === "system") || (parts[0] === "space-field" && parts[1] === "body")
              ? "markdown"
              : "text";
      this.ensureBox(id, kind);
    }
  }

  expectedText(id) {
    const parts = JSON.parse(id);
    const [kind, ...rest] = parts;
    if (kind === "space-field") {
      if (!this.spaceDraft) return null;
      return String((rest[0] === "body" ? this.spaceDraft.body : this.spaceDraft.value[rest[0]]) ?? "");
    }
    if (kind === "space-perm") {
      const row = this.spaceDraft?.value?.permissions?.[Number(rest[0])];
      return row && typeof row === "object" ? String(row[rest[1]] ?? "") : null;
    }
    if (kind === "inline-agent") {
      const [name, field] = rest;
      const agent = this.cfg?.value?.agents?.[name];
      return agent ? String(agent[field] ?? "") : null;
    }
    if (kind === "inline-perm") {
      const [name, index, field] = rest;
      const row = this.cfg?.value?.agents?.[name]?.permissions?.[Number(index)];
      return row && typeof row === "object" ? String(row[field] ?? "") : null;
    }
    if (kind === "pkey") return rest[0];
    if (kind === "mkey") return rest[1];
    if (kind === "p") {
      const [pkey, what, a] = rest;
      const p = this.cfg?.value?.providers?.[pkey];
      if (!p) return null;
      if (what === "top") return p[a] === undefined ? "" : String(p[a]);
      if (what === "settings") {
        const v = p.settings?.[a];
        return v === undefined || v === null ? "" : String(v);
      }
      return null;
    }
    if (kind === "m") {
      const [pkey, mid, what] = rest;
      const m = this.modelsOf(pkey)[mid];
      if (!m) return null;
      if (what === "name") return m.name === undefined ? "" : String(m.name);
      return null; // rest has its own expected below
    }
    if (kind === "perm") {
      const [scope, i, field] = rest;
      const rows = scope === "cfg" ? this.permRows() : this.agentRows[scope];
      const row = rows?.[Number(i)];
      return row ? String(row[field] ?? "") : null;
    }
    if (kind === "a") {
      const [name, what] = rest;
      const a = this.agent(name);
      if (!a) return null;
      if (what === "body") return a.body;
      const e = a.entries.find((x) => x.key === what);
      return e ? String(e.items[0]?.raw ?? "") : "";
    }
    return null;
  }

  expectedJson(id) {
    const parts = JSON.parse(id);
    const [kind, ...rest] = parts;
    if (kind === "m") {
      const [pkey, mid, what] = rest;
      if (what !== "rest") return null;
      const m = this.modelsOf(pkey)[mid];
      if (!m) return null;
      const o = { ...m };
      delete o.name;
      return JSON.stringify(o, null, 2);
    }
    if (kind === "p" && rest[1] === "settings-json") {
      const [pkey, , skey] = rest;
      const v = this.cfg?.value?.providers?.[pkey]?.settings?.[skey];
      return v === undefined ? null : JSON.stringify(v, null, 2);
    }
    return null;
  }

  // ------------------------------------------------------------- pieces

  heading(t, text) {
    return div().pt(16).pb(2).text_size(12).font_semibold().text_color(t.dim).child(text.toUpperCase());
  }

  button(t, id, label, onClick, opts = {}) {
    return div()
      .id(id)
      .flex_none()
      .px(12)
      .py(5)
      .rounded(7)
      .border_1()
      .border_color(opts.danger ? t.ansi1 : t.border)
      .bg(t.raised)
      .cursor_pointer()
      .text_size(13)
      .text_color(opts.danger ? t.ansi1 : t.foreground)
      .hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => onClick(cx))
      .child(label);
  }

  noteLine(t, key) {
    const text = this.notes[key];
    if (!text) return div();
    return div().pt(6).text_size(12.5).text_color(t.ansi1).child(text);
  }

  savedLine(t, key) {
    const text = this.notes[key];
    if (!text) return div();
    return div().pt(6).text_size(12.5).text_color(t.dim).child(text);
  }

  label(t, text) {
    return div().w(110).flex_none().text_size(12.5).text_color(t.muted).child(text);
  }

  // A one-line text box bound to an id; follows the file while unfocused.
  // Boxes are created by syncInputs (outside render); here we only look up.
  textBox(t, id, placeholder, opts = {}) {
    const box = this.inputs.get(id);
    if (!box) return this.staticBox(t, id, opts.w ?? 320, 28);
    const expected = this.expectedText(id);
    if (expected !== null) this.follow(id, box, expected);
    const refused = this.notes[`id:${id}`];
    return h_flex()
      .gap(6)
      .items_center()
      .child(
        div()
          .rounded(7)
          .border_1()
          .border_color(refused ? t.ansi1 : box.focused ? t.accent : t.border)
          .bg(t.background)
          .w(opts.w ?? 320)
          .h(28)
          .px(8)
          .flex()
          .items_center()
          .child(Input.new(box.state).h(26).w_full().text_size(13).text_color(t.foreground)),
      )
      .children(opts.extra ?? []);
  }

  // Shown when a box is missing (syncInputs hasn't caught up): static text.
  staticBox(t, id, w, h) {
    const expected = this.expectedText(id) ?? this.expectedJson(id);
    return div()
      .rounded(7)
      .border_1()
      .border_color(t.border)
      .bg(t.background)
      .when(w > 0, (el) => el.w(w))
      .when(!(w > 0), (el) => el.w_full())
      .h(h)
      .px(8)
      .flex()
      .items_center()
      .child(div().text_size(13).text_color(t.dim).child(expected === null || expected === "" ? "…" : String(expected)));
  }

  jsonBox(t, id, opts = {}) {
    const box = this.inputs.get(id);
    if (!box) return this.staticBox(t, id, -1, opts.h ?? JSON_H);
    const expected = this.expectedJson(id);
    if (expected !== null) this.follow(id, box, expected);
    const refused = this.notes[`id:${id}`];
    return div()
      .rounded(7)
      .border_1()
      .border_color(refused ? t.ansi1 : box.focused ? t.accent : t.border)
      .bg(t.background)
      .w_full()
      .h(opts.h ?? JSON_H)
      .p(6)
      .child(Editor.new(box.state).size_full());
  }

  segments(t, choices, now, onPick) {
    return h_flex()
      .gap(2)
      .flex_none()
      .children(choices.map((c) => {
        const on = c === now;
        return div()
          .id(`seg-${c}`)
          .px(8)
          .py(3)
          .rounded(6)
          .border_1()
          .border_color(on ? t.accent : t.border)
          .bg(on ? t.accent : t.raised)
          .cursor_pointer()
          .on_click((_e, cx) => onPick(c, cx))
          .child(div().text_size(12.5).text_color(on ? t.accent_foreground : t.muted).child(c));
      }));
  }

  // ---------------------------------------------------------------- pages

  nav(t) {
    return v_flex()
      .flex_none()
      .w(200)
      .h_full()
      .p(10)
      .gap(2)
      .border_r(1)
      .border_color(t.border)
      .child(div().px(10).pt(6).pb(12).text_size(16).font_semibold().text_color(t.foreground).child("OpenCode Config"))
      .child(
        div()
          .id("occ-nav")
          .flex_1()
          .min_h(0)
          .overflow_y_scroll()
          .child(
            v_flex()
              .gap(2)
              .children(
                SECTIONS.map((s) => {
                  const on = s.id === this.section;
                  const attention =
                    (s.id === "providers" || s.id === "permissions") && (this.cfgDirty() || Boolean(this.cfg?.error))
                      ? true
                      : s.id === "agents" && (this.anyAgentDirty() || this.agents.some((a) => a.error))
                        ? true
                        : false;
                  return h_flex()
                    .id(`occ-nav-${s.id}`)
                    .gap(8)
                    .px(10)
                    .py(7)
                    .items_center()
                    .rounded(7)
                    .cursor_pointer()
                    .bg(on ? t.raised : "#00000000")
                    .hover((el) => el.bg(t.raised))
                    .on_click((_e, cx) => {
                      this.section = s.id;
                      this.handle.focus();
                      cx.notify();
                    })
                    .child(div().flex_1().min_w(0).truncate().text_size(13.5).text_color(on ? t.foreground : t.muted).child(s.label))
                    .when(attention, (el) => el.child(div().w(7).h(7).rounded(4).bg(t.ansi1)));
                }),
              ),
          ),
      )
      .child(div().px(10).pt(6).text_size(11).text_color(t.dim).child(`Backups: ${backupDir()}`))
      .child(this.button(t, "occ-close", "Close", () => this.close()));
  }

  render(cx) {
    try {
      return this.renderView(cx);
    } catch (e) {
      // Surface render crashes in-view instead of the framework's banner.
      this.renderError = e?.stack ?? String(e);
      const t = theme();
      return v_flex()
        .id("opencode-config")
        .size_full()
        .p(16)
        .gap(8)
        .child(div().text_size(14).font_semibold().text_color(t.ansi1).child("Render error"))
        .child(div().text_size(12).text_color(t.foreground).child(this.renderError));
    }
  }

  renderView(cx) {
    const t = theme();
    return h_flex()
      .id("opencode-config")
      .track_focus(this.handle)
      .size_full()
      .min_h(0)
      .items_start()
      .bg(t.popover)
      .on_key_down((e, cx) => {
        if (e.key !== "escape") return;
        cx.stop_propagation();
        this.close();
      })
      .child(this.nav(t))
      .child(
        div()
          .relative()
          .flex_1()
          .min_w(0)
          .h_full()
          .child(
            div()
              .id("occ-body")
              .size_full()
              .overflow_y_scroll()
              .child(v_flex().px(24).py(18).gap(8).child(this.configSource(t)).child(this.body(t))),
          )
          .child(Scrollbar.vertical("occ-body").mode("always").absolute().inset_0()),
      );
  }

  configSource(t) {
    const cfg = this.cfg;
    if (!cfg) return div();
    const row = h_flex().gap(8).items_center()
      .child(div().min_w(0).truncate().text_size(12).text_color(t.dim).child(cfg.path));
    if (!cfg.both) return row;
    const other = filename(cfg.path) === "opencode.json" ? "opencode.jsonc" : "opencode.json";
    return row
      .child(div().text_size(12).text_color(t.dim).child("Both files exist"))
      .when(!this.cfgDirty() && !this.savingConfig, (el) =>
        el.child(this.button(t, "occ-config-source", `Edit ${other}`, (cx) => cx.spawn(async (cx) => {
          if (this.cfgDirty() || this.savingConfig) return;
          this.configPreference = joinPath(this.configDir, other);
          await this.loadCfg();
          delete this.notes["cfg-save"];
          delete this.notes["cfg-saved"];
          delete this.notes["cfg-stale"];
          this.syncInputs();
          cx.notify();
        }))));
  }

  body(t) {
    if (!this.loaded) return div().text_size(13).text_color(t.dim).child("Loading…");
    if (this.section === "providers") return this.providersPage(t);
    if (this.section === "permissions") return this.permissionsPage(t);
    if (this.section === "agents") return this.agentsPage(t);
    return this.mcpPage(t);
  }

  // ---------------------------------------------------- providers & models

  providersPage(t) {
    const providers = this.cfg?.value?.providers ?? {};
    const keys = Object.keys(providers);
    const pkey = this.providerSel && keys.includes(this.providerSel) ? this.providerSel : keys[0] ?? null;
    return v_flex()
      .gap(8)
      .child(this.heading(t, "Providers"))
      .child(this.noteLine(t, "cfg"))
      .child(this.savedLine(t, "cfg-saved"))
      .child(this.noteLine(t, "cfg-stale"))
      .child(
        h_flex()
          .gap(6)
          .items_center()
          .flex_wrap()
          .child(this.textBox(t, JSON.stringify(["new", "provider"]), "new-provider key", { w: 200 }))
          .child(this.button(t, "occ-add-provider", "Add provider", (cx) => this.addProvider(cx)))
          .child(div().flex_1())
          .child(this.button(t, "occ-reload-cfg", "Reload", (cx) => cx.spawn(async (cx) => { await this.loadCfg(); this.syncInputs(); cx.notify(); })))
          .when(this.cfgDirty(), (el) => el.child(this.button(t, "occ-save-cfg", "Save config", (cx) => cx.spawn(async (cx) => this.saveCfg(cx))))),
      )
      .child(
        h_flex()
          .gap(16)
          .items_start()
          .child(this.providerList(t, keys, pkey))
          .child(this.providerDetail(t, pkey)),
      );
  }

  providerList(t, keys, sel) {
    return v_flex()
      .flex_none()
      .w(190)
      .gap(2)
      .children(
        keys.length
          ? keys.map((k) => {
              const on = k === sel;
              return h_flex()
                .id(`occ-prov-${k}`)
                .px(10)
                .py(6)
                .rounded(7)
                .cursor_pointer()
                .bg(on ? t.raised : "#00000000")
                .hover((el) => el.bg(t.raised))
                .on_click((_e, cx) => {
                  this.providerSel = k;
                  this.modelSel = null;
                  this.handle.focus();
                  cx.notify();
                })
                .child(div().flex_1().min_w(0).truncate().text_size(13).text_color(on ? t.foreground : t.muted).child(k))
                .child(div().text_size(11).text_color(t.dim).child(`${Object.keys(this.modelsOf(k)).length} models`));
            })
          : [div().text_size(12.5).text_color(t.dim).child("No providers yet.")],
      );
  }

  providerDetail(t, pkey) {
    if (!pkey) return div().text_size(13).text_color(t.dim).child("Add a provider to edit it.");
    const p = this.cfg.value.providers[pkey] ?? {};
    const settings = p.settings && typeof p.settings === "object" ? p.settings : null;
    const models = this.modelsOf(pkey);
    const modelKeys = Object.keys(models);
    const mid = this.modelSel && modelKeys.includes(this.modelSel) ? this.modelSel : modelKeys[0] ?? null;
    return v_flex()
      .flex_1()
      .min_w(0)
      .gap(4)
      .child(
        h_flex().gap(8).items_center().flex_wrap().child(this.label(t, "key")).child(
          this.textBox(t, JSON.stringify(["pkey", pkey]), "provider key", { w: 240 }),
        ),
      )
      .child(
        h_flex().gap(8).items_center().flex_wrap().child(this.label(t, "package")).child(
          this.textBox(t, JSON.stringify(["p", pkey, "top", "package"]), "@opencode/ai/providers/openai-compatible", { w: 420 }),
        ),
      )
      .child(
        h_flex().gap(8).items_center().flex_wrap().child(this.label(t, "name")).child(
          this.textBox(t, JSON.stringify(["p", pkey, "top", "name"]), "display name", { w: 320 }),
        ),
      )
      .child(
        h_flex().gap(8).items_center().flex_wrap().child(this.label(t, "")).child(
          this.button(t, "occ-del-provider", `Delete provider "${pkey}"`, (cx) => this.removeProvider(pkey, cx), { danger: true }),
        ),
      )
      .child(this.heading(t, "Settings"))
      .child(
        settings
          ? v_flex()
              .gap(4)
              .children(
                Object.keys(settings).map((skey) => this.settingRow(t, pkey, skey, settings[skey])),
              )
          : div().text_size(12.5).text_color(t.dim).child("No settings."),
      )
      .child(this.heading(t, "Models"))
      .child(
        h_flex()
          .gap(6)
          .items_center()
          .flex_wrap()
          .child(this.textBox(t, JSON.stringify(["new", "model"]), "new-model-id", { w: 200 }))
          .child(this.button(t, "occ-add-model", "Add model", (cx) => this.addModel(cx)))
          .child(div().flex_1())
          .when(this.cfgDirty(), (el) => el.child(this.button(t, "occ-save-cfg2", "Save config", (cx) => cx.spawn(async (cx) => this.saveCfg(cx))))),
      )
      .child(
        modelKeys.length
          ? h_flex()
              .gap(4)
              .flex_wrap()
              .children(
                modelKeys.map((k) => {
                  const on = k === mid;
                  return div()
                    .id(`occ-model-${k}`)
                    .px(10)
                    .py(4)
                    .rounded(7)
                    .border_1()
                    .border_color(on ? t.accent : t.border)
                    .bg(on ? t.accent : t.raised)
                    .cursor_pointer()
                    .on_click((_e, cx) => {
                      this.modelSel = k;
                      this.handle.focus();
                      cx.notify();
                    })
                    .child(div().text_size(12.5).text_color(on ? t.accent_foreground : t.muted).child(k));
                }),
              )
          : div().text_size(12.5).text_color(t.dim).child("No models."),
      )
      .child(this.modelDetail(t, pkey, mid));
  }

  settingRow(t, pkey, skey, value) {
    const isSecret = skey.toLowerCase().includes("key") || skey.toLowerCase().includes("token");
    const id = JSON.stringify(["p", pkey, typeof value === "object" ? "settings-json" : "settings", skey]);
    if (typeof value === "object" && value !== null) {
      return v_flex()
        .gap(2)
        .pt(4)
        .child(div().text_size(12.5).text_color(t.muted).child(skey))
        .child(this.jsonBox(t, id));
    }
    const kind = refKind(value);
    const extra = [];
    if (isSecret && kind === "literal") {
      extra.push(
        this.button(t, `occ-env-${pkey}-${skey}`, `Use {env:${suggestEnvName(pkey)}}`, (cx) => {
          this.applyEdit(JSON.parse(id), `{env:${suggestEnvName(pkey)}}`, cx);
          this.notes["cfg"] = `Set ${suggestEnvName(pkey)} in your environment — the old value is in the backup.`;
          cx.notify();
        }),
      );
    }
    if (kind !== "literal") extra.push(div().text_size(12).text_color(t.dim).child(`references ${kind === "env" ? "an environment variable" : "a file"}`));
    return h_flex()
      .gap(8)
      .items_center()
      .child(this.label(t, skey))
      .child(this.textBox(t, id, skey, { w: 360, extra }));
  }

  modelDetail(t, pkey, mid) {
    if (!mid) return div();
    const models = this.modelsOf(pkey);
    if (!(mid in models)) return div();
    const restId = JSON.stringify(["m", pkey, mid, "rest"]);
    return v_flex()
      .gap(4)
      .pt(6)
      .child(
        h_flex().gap(8).items_center().flex_wrap().child(this.label(t, "id")).child(
          this.textBox(t, JSON.stringify(["mkey", pkey, mid]), "model id", { w: 240 }),
        ),
      )
      .child(
        h_flex().gap(8).items_center().flex_wrap().child(this.label(t, "name")).child(
          this.textBox(t, JSON.stringify(["m", pkey, mid, "name"]), "display name", { w: 320 }),
        ),
      )
      .child(
        h_flex().gap(8).items_center().flex_wrap().child(this.label(t, "")).child(
          this.button(t, "occ-del-model", `Delete model "${mid}"`, (cx) => this.removeModel(pkey, mid, cx), { danger: true }),
        ),
      )
      .child(div().pt(6).text_size(12.5).text_color(t.muted).child("Everything except the name (limits, capabilities, body, variants…):"))
      .child(this.jsonBox(t, restId));
  }

  // ------------------------------------------------------------- permissions

  permissionsPage(t) {
    const rows = this.permRows();
    return v_flex()
      .gap(8)
      .child(this.heading(t, "Permissions"))
      .child(div().text_size(12.5).text_color(t.dim).child("Rules OpenCode checks in order. Agent files have their own rules, edited on the Agents page."))
      .child(this.noteLine(t, "cfg"))
      .child(this.savedLine(t, "cfg-saved"))
      .child(this.noteLine(t, "cfg-stale"))
      .child(
        h_flex()
          .gap(6)
          .child(this.button(t, "occ-add-perm", "Add rule", (cx) => this.addPermRow("cfg", cx)))
          .child(div().flex_1())
          .child(this.button(t, "occ-reload-cfg3", "Reload", (cx) => cx.spawn(async (cx) => { await this.loadCfg(); this.syncInputs(); cx.notify(); })))
          .when(this.cfgDirty(), (el) => el.child(this.button(t, "occ-save-cfg4", "Save config", (cx) => cx.spawn(async (cx) => this.saveCfg(cx))))),
      )
      .child(
        rows.length
          ? v_flex()
              .gap(4)
              .children(rows.map((_row, i) => this.permRow(t, "cfg", rows, i)))
          : div().text_size(12.5).text_color(t.dim).child("No rules."),
      );
  }

  permRow(t, scope, rows, i) {
    const row = rows[i];
    const effectOn = EFFECTS.includes(row.effect);
    return h_flex()
      .gap(6)
      .items_center()
      .flex_wrap()
      .child(
        h_flex().gap(2).flex_none().children([
          this.smallButton(t, `occ-perm-up-${scope}-${i}`, "↑", (cx) => this.movePermRow(scope, i, -1, cx)),
          this.smallButton(t, `occ-perm-down-${scope}-${i}`, "↓", (cx) => this.movePermRow(scope, i, 1, cx)),
        ]),
      )
      .child(this.textBox(t, JSON.stringify(["perm", scope, String(i), "action"]), "action (edit, shell…)", { w: 150 }))
      .child(this.textBox(t, JSON.stringify(["perm", scope, String(i), "resource"]), "resource (*, path…)", { w: 260 }))
      .child(
        effectOn
          ? this.segments(t, EFFECTS, row.effect, (v, cx) => this.applyEdit(JSON.stringify(["perm", scope, String(i), "effect"]), v, cx))
          : this.textBox(t, JSON.stringify(["perm", scope, String(i), "effect"]), "effect", { w: 100 }),
      )
      .child(this.smallButton(t, `occ-perm-del-${scope}-${i}`, "✕", (cx) => this.removePermRow(scope, i, cx), true));
  }

  smallButton(t, id, label, onClick, danger = false) {
    return div()
      .id(id)
      .px(7)
      .py(4)
      .rounded(6)
      .border_1()
      .border_color(danger ? t.ansi1 : t.border)
      .bg(t.raised)
      .cursor_pointer()
      .text_size(12.5)
      .text_color(danger ? t.ansi1 : t.muted)
      .hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => onClick(cx))
      .child(label);
  }

  // ------------------------------------------------------------------ agents

  agentsPage(t) {
    return v_flex()
      .gap(8)
      .child(this.heading(t, "Current space · project agents"))
      .child(this.spaceAgentsPage(t))
      .child(this.heading(t, "Global · config agents"))
      .child(this.inlineAgentsPage(t))
      .child(this.heading(t, "Global · agent files"))
      .child(div().text_size(12.5).text_color(t.dim).child("New agents go in the global agents folder. The legacy agent folder is also read."))
      .child(this.noteLine(t, "agents"))
      .child(this.savedLine(t, "agents-saved"))
      .child(this.noteLine(t, "agents-stale"))
      .child(
        h_flex()
          .gap(6)
          .items_center()
          .flex_wrap()
          .child(this.textBox(t, JSON.stringify(["new", "agent"]), "new-agent", { w: 200 }))
          .child(this.button(t, "occ-new-agent", "Create", (cx) => cx.spawn(async (cx) => this.createAgent(cx))))
          .child(div().flex_1())
          .child(this.button(t, "occ-reload-agents", "Reload", (cx) => cx.spawn(async (cx) => { await this.loadAgents(); this.syncInputs(); cx.notify(); })))
          .when(this.anyAgentDirty(), (el) =>
            el.child(this.button(t, "occ-save-agents", "Save changed agents", (cx) => cx.spawn(async (cx) => {
              for (const a of this.agents) if (this.agentDirty(a)) await this.saveAgent(a, cx);
            }))),
          ),
      )
      .child(
        h_flex()
          .gap(16)
          .items_start()
          .child(this.agentList(t))
          .child(this.agentDetail(t, this.agent(this.agentSel))),
      );
  }

  spaceAgentsPage(t) {
    const context = this.spaceAgentContext;
    if (!context) return div().text_size(12.5).text_color(t.dim).child("No active space is available.");
    const selected = this.spaceAgents.find((a) => a.id === this.spaceAgentSel) ?? this.spaceAgents[0];
    return v_flex().gap(8)
      .child(div().text_size(12.5).text_color(t.dim).child(
        `${context.name} · ${context.machine ?? "this machine"} · ${context.cwd || "folder unavailable"}`,
      ))
      .child(div().text_size(12).text_color(t.dim).child(
        context.machine
          ? "Remote project definitions are read-only: Herdr cannot safely write to remote machines."
          : "Project definitions are listed by source. OpenCode may merge definitions with the same ID.",
      ))
      .child(this.noteLine(t, "space-agents"))
      .child(this.noteLine(t, "space-edit"))
      .child(this.savedLine(t, "space-edit-saved"))
      .when(Boolean(this.spaceDraft) && this.spaceDraft?.context !== JSON.stringify(context), (el) =>
        el.child(h_flex().gap(8).items_center().flex_wrap()
          .child(div().text_size(12.5).text_color(t.ansi1).child(`An edit for ${this.spaceDraft?.path} is still open. Return to its space to save.`))
          .child(this.button(t, "occ-discard-other-space", "Discard edit", (cx) => this.discardSpaceEdit(cx), { danger: true }))))
      .child(this.spaceAgents.length
        ? h_flex().gap(16).items_start()
            .child(v_flex().w(170).flex_none().gap(2).children(this.spaceAgents.map((a, i) =>
              div().id(`occ-space-agent-${i}`).px(10).py(6).rounded(7).cursor_pointer()
                .bg(a.id === selected?.id ? t.raised : "#00000000")
                .hover((el) => el.bg(t.raised))
                .on_click((_e, cx) => {
                  if (this.spaceDraft && this.spaceDraft.id !== a.id) {
                    this.notes["space-edit"] = "Save or discard the current space edit before selecting another agent.";
                  } else {
                    this.spaceAgentSel = a.id;
                    delete this.notes["space-edit"];
                  }
                  cx.notify();
                })
                .child(div().text_size(13).text_color(a.id === selected?.id ? t.foreground : t.muted).child(a.name))
                .child(div().text_size(11).text_color(t.dim).child(a.source === "file" ? "SPACE · FILE" : "SPACE · CONFIG")))))
            .child(this.spaceAgentDetail(t, selected))
        : div().text_size(12.5).text_color(t.dim).child("No project agent definitions found for this folder."));
  }

  spaceAgentDetail(t, agent) {
    if (!agent) return div();
    if (this.spaceDraft?.id === agent.id && this.spaceDraft.context === JSON.stringify(this.spaceAgentContext)) {
      return this.spaceAgentEditor(t, this.spaceDraft);
    }
    const value = agent.value ?? {};
    const text = (value) => {
      if (Array.isArray(value) && value.length === 1) value = value[0];
      return typeof value === "string" || typeof value === "number" ? String(value) : "";
    };
    const fields = ["description", "mode", "model"].filter((key) => text(value[key]));
    const system = agent.source === "file" ? agent.body : text(value.system) || text(value.prompt);
    const permissions = value.permissions ?? value.permission;
    let rules = [];
    if (Array.isArray(permissions)) {
      rules = permissions.map((r) => `${text(r?.action) || "?"} · ${text(r?.resource) || "*"} · ${text(r?.effect) || "?"}`);
    } else if (permissions && typeof permissions === "object") {
      rules = Object.entries(permissions).flatMap(([action, effect]) =>
        typeof effect === "string" ? [`${action} · * · ${effect}`]
          : effect && typeof effect === "object"
            ? Object.entries(effect).map(([resource, result]) => `${action} · ${resource} · ${text(result) || "?"}`)
            : []);
    }
    return v_flex().flex_1().min_w(0).gap(5)
      .child(div().text_size(14).font_semibold().text_color(t.foreground).child(`${agent.name} · SPACE`))
      .child(div().text_size(12).text_color(t.dim).child(agent.path))
      .when(!agent.error && !this.spaceAgentContext?.machine, (el) =>
        el.child(this.button(t, "occ-space-edit", "Edit space agent", (cx) => this.startSpaceEdit(agent, cx))))
      .when(Boolean(agent.error), (el) => el.child(div().text_size(12.5).text_color(t.ansi1).child(`Could not parse agent: ${agent.error}`)))
      .children(fields.map((key) => div().text_size(12.5).text_color(t.muted).child(`${key}: ${text(value[key])}`)))
      .when(Boolean(system), (el) => el.child(this.heading(t, "Instructions")).child(div().text_size(12.5).text_color(t.foreground).child(system)))
      .when(rules.length > 0, (el) => el.child(this.heading(t, "Permissions")).children(
        rules.map((rule) => div().text_size(12.5).text_color(t.muted).child(rule)),
      ));
  }

  spaceAgentEditor(t, d) {
    const field = (name, placeholder, width) => {
      if (d.value[name] !== undefined && typeof d.value[name] !== "string") {
        return div().text_size(12.5).text_color(t.dim).child(`${name} has a non-text value and is preserved.`);
      }
      return h_flex().gap(8).items_center().flex_wrap().child(this.label(t, name))
        .child(this.textBox(t, JSON.stringify(["space-field", name]), placeholder, { w: width }));
    };
    const canEditBody = d.source === "file" || d.value[d.systemKey] === undefined || typeof d.value[d.systemKey] === "string";
    const rules = d.value.permissions;
    return v_flex().flex_1().min_w(0).gap(4)
      .child(div().text_size(14).font_semibold().text_color(t.foreground).child(`${d.name} · SPACE · EDITING`))
      .child(div().text_size(12).text_color(t.dim).child(d.path))
      .child(field("description", "what this agent does", 400))
      .child(field("mode", "primary, subagent, or all", 200))
      .child(field("model", "provider/model#variant", 320))
      .child(this.heading(t, "Instructions"))
      .child(canEditBody ? this.markdownBox(t, JSON.stringify(["space-field", "body"]))
        : div().text_size(12.5).text_color(t.dim).child("Instructions have a non-text value and are preserved."))
      .child(this.heading(t, "Permissions"))
      .child(d.source === "agents" && (rules === undefined || Array.isArray(rules))
        ? rules?.length
          ? v_flex().gap(4).children(rules.map((row, i) => this.spacePermissionRow(t, row, i)))
          : div().text_size(12.5).text_color(t.dim).child("No permission rules.")
        : div().text_size(12.5).text_color(t.dim).child("Existing permissions are preserved; edit this format in its source file."))
      .when(d.source === "agents" && (rules === undefined || Array.isArray(rules)), (el) =>
        el.child(this.button(t, "occ-space-add-rule", "Add rule", (cx) => this.editSpacePermission("add", 0, cx))))
      .child(h_flex().gap(8).pt(8).flex_wrap()
        .child(this.button(t, "occ-space-save", "Save space agent", (cx) => cx.spawn(async (cx) => this.saveSpaceEdit(cx))))
        .child(this.button(t, "occ-space-discard", "Discard", (cx) => this.discardSpaceEdit(cx))));
  }

  spacePermissionRow(t, row, i) {
    if (!row || typeof row !== "object" || Array.isArray(row)) {
      return div().text_size(12.5).text_color(t.dim).child(`Rule ${i + 1} has an unsupported format and is preserved.`);
    }
    return h_flex().gap(6).items_center().flex_wrap()
      .child(this.smallButton(t, `occ-space-up-${i}`, "↑", (cx) => this.editSpacePermission("up", i, cx)))
      .child(this.smallButton(t, `occ-space-down-${i}`, "↓", (cx) => this.editSpacePermission("down", i, cx)))
      .child(this.textBox(t, JSON.stringify(["space-perm", String(i), "action"]), "action", { w: 150 }))
      .child(this.textBox(t, JSON.stringify(["space-perm", String(i), "resource"]), "resource", { w: 200 }))
      .child(this.segments(t, EFFECTS, row.effect, (value, cx) => {
        this.applyEdit(["space-perm", String(i), "effect"], value, cx);
        cx.notify();
      }))
      .child(this.smallButton(t, `occ-space-del-${i}`, "✕", (cx) => this.editSpacePermission("remove", i, cx), true));
  }

  inlineAgentsPage(t) {
    const agents = this.cfg?.value?.agents;
    const valid = agents === undefined || (agents && typeof agents === "object" && !Array.isArray(agents));
    const keys = valid && agents ? Object.keys(agents) : [];
    const selected = keys.includes(this.inlineAgentSel) ? this.inlineAgentSel : keys[0];
    return v_flex()
      .gap(8)
      .child(div().text_size(12.5).text_color(t.dim).child("Agents defined in the selected config file. Other fields are preserved when you edit."))
      .child(this.noteLine(t, "inline-agents"))
      .child(this.noteLine(t, "cfg"))
      .child(this.noteLine(t, "cfg-save"))
      .child(this.noteLine(t, "cfg-stale"))
      .child(this.savedLine(t, "cfg-saved"))
      .child(h_flex().gap(6).items_center().flex_wrap()
        .child(this.textBox(t, JSON.stringify(["new", "inline-agent"]), "agent-id", { w: 200 }))
        .child(this.button(t, "occ-add-inline-agent", "Add agent", (cx) => this.addInlineAgent(cx)))
        .when(this.cfgDirty(), (el) => el.child(this.button(t, "occ-save-inline-agents", "Save config", (cx) => cx.spawn(async (cx) => this.saveCfg(cx))))))
      .child(!valid
        ? div().text_size(12.5).text_color(t.ansi1).child("The agents section is not an object and cannot be edited here.")
        : keys.length
          ? h_flex().gap(16).items_start()
              .child(v_flex().w(170).flex_none().gap(2).children(keys.map((name) =>
                div().id(`occ-inline-agent-${name}`).px(10).py(6).rounded(7).cursor_pointer()
                  .bg(name === selected ? t.raised : "#00000000")
                  .hover((el) => el.bg(t.raised))
                  .on_click((_e, cx) => { this.inlineAgentSel = name; this.syncInputs(); cx.notify(); })
                  .child(div().text_size(13).text_color(name === selected ? t.foreground : t.muted).child(name)))))
              .child(this.inlineAgentDetail(t, selected, agents[selected]))
          : div().text_size(12.5).text_color(t.dim).child("No agents defined in the config."));
  }

  inlineAgentDetail(t, name, agent) {
    if (!agent || typeof agent !== "object" || Array.isArray(agent)) {
      return div().text_size(12.5).text_color(t.ansi1).child("This agent is not an object and cannot be edited here.");
    }
    const field = (key, placeholder, width) => {
      if (agent[key] !== undefined && typeof agent[key] !== "string") {
        return div().text_size(12.5).text_color(t.dim).child(`${key} has a non-text value and is preserved.`);
      }
      return h_flex().gap(8).items_center().flex_wrap().child(this.label(t, key))
        .child(this.textBox(t, JSON.stringify(["inline-agent", name, key]), placeholder, { w: width }));
    };
    const rows = agent.permissions;
    return v_flex().flex_1().min_w(0).gap(4)
      .child(div().text_size(14).font_semibold().text_color(t.foreground).child(name))
      .child(field("description", "what this agent does", 400))
      .child(field("mode", "primary, subagent, or all", 200))
      .child(field("model", "provider/model#variant", 320))
      .child(this.heading(t, "Instructions"))
      .child(agent.system === undefined || typeof agent.system === "string"
        ? this.markdownBox(t, JSON.stringify(["inline-agent", name, "system"]))
        : div().text_size(12.5).text_color(t.dim).child("Instructions have a non-text value and are preserved."))
      .child(this.heading(t, "Permissions"))
      .child(rows === undefined || Array.isArray(rows)
        ? rows?.length
          ? v_flex().gap(4).children(rows.map((row, i) => this.inlinePermissionRow(t, name, row, i)))
          : div().text_size(12.5).text_color(t.dim).child("No permission rules.")
        : div().text_size(12.5).text_color(t.dim).child("Permissions have an unsupported format and are preserved."))
      .when(rows === undefined || Array.isArray(rows), (el) =>
        el.child(this.button(t, "occ-add-inline-perm", "Add rule", (cx) => this.editInlinePermission(name, "add", 0, cx))))
      .child(h_flex().gap(8).pt(8).flex_wrap()
        .when(this.cfgDirty(), (el) => el.child(this.button(t, "occ-save-inline-detail", "Save config", (cx) => cx.spawn(async (cx) => this.saveCfg(cx)))))
        .child(this.button(t, "occ-remove-inline-agent", "Remove agent", (cx) => this.removeInlineAgent(name, cx), { danger: true })));
  }

  inlinePermissionRow(t, name, row, i) {
    if (!row || typeof row !== "object" || Array.isArray(row)) {
      return div().text_size(12.5).text_color(t.dim).child(`Rule ${i + 1} has an unsupported format and is preserved.`);
    }
    return h_flex().gap(6).items_center().flex_wrap()
      .child(this.smallButton(t, `occ-inline-up-${i}`, "↑", (cx) => this.editInlinePermission(name, "up", i, cx)))
      .child(this.smallButton(t, `occ-inline-down-${i}`, "↓", (cx) => this.editInlinePermission(name, "down", i, cx)))
      .child(this.textBox(t, JSON.stringify(["inline-perm", name, String(i), "action"]), "action", { w: 150 }))
      .child(this.textBox(t, JSON.stringify(["inline-perm", name, String(i), "resource"]), "resource", { w: 200 }))
      .child(this.segments(t, EFFECTS, row.effect, (value, cx) => {
        this.applyEdit(["inline-perm", name, String(i), "effect"], value, cx);
        cx.notify();
      }))
      .child(this.smallButton(t, `occ-inline-del-${i}`, "✕", (cx) => this.editInlinePermission(name, "remove", i, cx), true));
  }

  agentList(t) {
    return v_flex()
      .flex_none()
      .w(170)
      .gap(2)
      .children(
        this.agents.length
          ? this.agents.map((a) => {
              const on = a.name === this.agentSel;
              const dirty = this.agentDirty(a);
              return h_flex()
                .id(`occ-agent-${a.name}`)
                .gap(6)
                .px(10)
                .py(6)
                .rounded(7)
                .cursor_pointer()
                .bg(on ? t.raised : "#00000000")
                .hover((el) => el.bg(t.raised))
                .on_click((_e, cx) => {
                  this.agentSel = a.name;
                  this.handle.focus();
                  cx.notify();
                })
                .child(div().flex_1().min_w(0).truncate().text_size(13).text_color(on ? t.foreground : t.muted).child(a.name))
                .when(dirty || Boolean(a.error), (el) => el.child(div().w(7).h(7).rounded(4).bg(a.error ? t.ansi1 : t.accent)));
            })
          : [div().text_size(12.5).text_color(t.dim).child("No agents yet.")],
      );
  }

  agentDetail(t, a) {
    if (!a) return div().text_size(13).text_color(t.dim).child("Create an agent to edit it.");
    if (a.error) {
      return v_flex()
        .flex_1()
        .min_w(0)
        .gap(6)
        .child(div().text_size(14).text_color(t.foreground).child(a.name))
        .child(div().text_size(13).text_color(t.ansi1).child(`This file's frontmatter isn't understood, so it isn't editable here: ${a.error}`))
        .child(div().text_size(12.5).text_color(t.dim).child("Fix it by hand, or delete the agent (its content goes to the backups)."))
        .child(this.button(t, "occ-del-agent-broken", "Delete agent", (cx) => cx.spawn(async (cx) => this.deleteAgent(a, cx)), { danger: true }));
    }
    const rows = this.agentRows[a.name] ?? [];
    return v_flex()
      .flex_1()
      .min_w(0)
      .gap(4)
      .child(div().text_size(14).font_semibold().text_color(t.foreground).child(`${a.name}.md`))
      .child(
        h_flex().gap(8).items_center().flex_wrap().child(this.label(t, "description")).child(
          this.textBox(t, JSON.stringify(["a", a.name, "description"]), "what this agent does", { w: 460 }),
        ),
      )
      .child(
        h_flex().gap(8).items_center().flex_wrap().child(this.label(t, "mode")).child(
          this.textBox(t, JSON.stringify(["a", a.name, "mode"]), "primary or subagent", { w: 200 }),
        ),
      )
      .child(
        h_flex().gap(8).items_center().flex_wrap().child(this.label(t, "model")).child(
          this.textBox(t, JSON.stringify(["a", a.name, "model"]), "provider/model", { w: 320 }),
        ),
      )
      .child(this.heading(t, "Permissions"))
      .child(
        rows.length
          ? v_flex().gap(4).children(rows.map((_row, i) => this.permRow(t, a.name, rows, i)))
          : div().text_size(12.5).text_color(t.dim).child("No permission rules."),
      )
      .child(this.button(t, "occ-add-agent-perm", "Add rule", (cx) => this.addPermRow(a.name, cx)))
      .child(this.heading(t, "Body"))
      .child(this.markdownBox(t, JSON.stringify(["a", a.name, "body"])))
      .child(
        h_flex()
          .gap(8)
          .pt(8)
          .child(this.button(t, "occ-save-agent", `Save ${a.name}`, (cx) => cx.spawn(async (cx) => this.saveAgent(a, cx))))
          .child(this.button(t, "occ-del-agent", "Delete agent", (cx) => cx.spawn(async (cx) => this.deleteAgent(a, cx)), { danger: true })),
      );
  }

  markdownBox(t, id) {
    const box = this.inputs.get(id);
    if (!box) return this.staticBox(t, id, -1, BODY_H);
    const expected = this.expectedText(id);
    if (expected !== null) this.follow(id, box, expected);
    return div()
      .rounded(7)
      .border_1()
      .border_color(box.focused ? t.accent : t.border)
      .bg(t.background)
      .w_full()
      .h(BODY_H)
      .p(6)
      .child(Editor.new(box.state).size_full());
  }

  // --------------------------------------------------------------------- mcp

  mcpPage(t) {
    const mcp = this.cfg?.value?.mcp;
    const servers = mcp?.servers ?? mcp;
    const entries = servers && typeof servers === "object" ? Object.entries(servers) : [];
    return v_flex()
      .gap(8)
      .child(this.heading(t, "MCP servers"))
      .child(div().text_size(12.5).text_color(t.dim).child("Read-only here: edit MCP servers in your OpenCode configuration. This page never writes them."))
      .child(
        entries.length
          ? v_flex()
              .gap(4)
              .children(
                entries.map(([name, def]) => {
                  const d = def && typeof def === "object" ? def : {};
                  const detail = d.url ?? d.command ?? "";
                  return h_flex()
                    .gap(10)
                    .items_center()
                    .px(10)
                    .py(6)
                    .rounded(7)
                    .border_1()
                    .border_color(t.border)
                    .bg(t.raised)
                    .child(div().w(180).flex_none().text_size(13).font_semibold().text_color(t.foreground).child(name))
                    .child(div().w(80).flex_none().text_size(12).text_color(t.dim).child(String(d.type ?? "")))
                    .child(div().flex_1().min_w(0).truncate().text_size(12.5).text_color(t.muted).child(String(detail)))
                    .child(d.disabled === true || d.enabled === false ? div().text_size(12).text_color(t.ansi1).child("disabled") : div());
                }),
              )
          : div().text_size(12.5).text_color(t.dim).child("No mcp block in the selected config file."),
      );
  }
}
