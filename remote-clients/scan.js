// Finds the other computers whose Herdr is connected here over SSH.
//
// Each of them runs `herdr-core connect` on this computer, started by the SSH server. The local
// window runs one too, but under the Herdr app, so what counts is a herdr-core below an sshd.
// No imports from "herdr" here: test/ runs this file with node.

// Prints every process as `pid ppid elapsed program`, "@@", then for each herdr-core
// `pid verb address`: verb is "connect" or "-", address is the SSH client's or "-". Only that one
// variable is taken from the program's environment.
const UNIX = `LC_ALL=C; export LC_ALL
ps -axo pid=,ppid=,etime=,comm= || exit 1
echo @@
for p in $(ps -axo pid=,comm= | awk '/[ \\/](herdr-core|hc)$/ { print $1 }'); do
  case " $(ps -ww -o args= -p "$p") " in *" connect "*) verb=connect ;; *) verb=- ;; esac
  if [ -d /proc/self ]; then
    from=$(tr '\\000' '\\n' 2>/dev/null <"/proc/$p/environ" | sed -n 's/^SSH_CONNECTION=//p')
  else
    from=$(ps -Eww -o command= -p "$p" | tr ' ' '\\n' | sed -n 's/^SSH_CONNECTION=//p')
  fi
  from=\${from%% *}
  echo "$p $verb \${from:--}"
done
exit 0`;

// The same first part, with the start time in milliseconds instead of the elapsed time. Windows
// hides the command line and environment of an administrator's SSH session, so the second part
// is netstat's list, whose rows name the process that holds each connection. No double quotes:
// they don't survive every way of passing a -Command.
const WINDOWS = `$ErrorActionPreference = 'Stop'
Get-CimInstance Win32_Process -Property ProcessId,ParentProcessId,Name,CreationDate | ForEach-Object {
  $at = 0
  if ($_.CreationDate) { $at = ([DateTimeOffset]$_.CreationDate).ToUnixTimeMilliseconds() }
  '{0} {1} {2} {3}' -f $_.ProcessId, $_.ParentProcessId, $at, $_.Name
}
'@@'
netstat -ano`;

export function command(platform) {
  return platform === "windows"
    ? ["powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", WINDOWS]]
    : ["sh", ["-c", UNIX]];
}

const isCore = (name) => /(^|[\\/])(herdr-core|hc)(\.exe)?$/i.test(name);
const isSshd = (name) => /(^|[\\/])sshd(-session|-auth)?(\.exe)?(:|$)/i.test(name);

// ps's elapsed time, [[days-]hours:]minutes:seconds, in milliseconds.
export function elapsedMs(text) {
  const m = /^(?:(?:(\d+)-)?(\d+):)?(\d+):(\d+)$/.exec(text);
  if (!m) return null;
  const [days, hours, minutes, seconds] = m.slice(1).map((n) => Number(n ?? 0));
  return (((days * 24 + hours) * 60 + minutes) * 60 + seconds) * 1000;
}

function processes(text, startedAt) {
  const all = new Map();
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*(\d+)\s+(\d+)\s+(\S+)\s+(.+?)\s*$/.exec(line);
    if (m) all.set(m[1], { pid: m[1], parent: m[2], started: startedAt(m[3]), name: m[4] });
  }
  return all;
}

// The sshds above a process, nearest first; empty when there is none, or when another herdr-core
// comes first (a server that a connection started is not a second connection).
function sshdsAbove(all, process) {
  const found = [], seen = new Set([process.pid]);
  for (let p = all.get(process.parent); p && !seen.has(p.pid); p = all.get(p.parent)) {
    seen.add(p.pid);
    if (isCore(p.name)) return [];
    if (isSshd(p.name)) found.push(p.pid);
  }
  return found;
}

// An IPv4 address written as IPv6, and a link-local address's interface, read as people write them.
const plain = (address) => address.replace(/^::ffff:(?=\d+\.)/i, "").replace(/%.*$/, "");

// The far end of each open connection held by one of `pids`. The state's name is translated on
// some Windows versions, so a listening row is told by its empty far end.
function farEnds(text, pids) {
  const out = [];
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*TCP\s+\S+\s+(\S+):(\d+)\s+.*\s(\d+)\s*$/i.exec(line);
    if (m && m[2] !== "0" && pids.has(m[3])) out.push(plain(m[1].replace(/^\[|\]$/g, "")));
  }
  return out;
}

// What a scan printed, as { clients: [{ pid, address, started }], maybe: [address] }, oldest
// first. `address` is null when it can't be told; `maybe` then lists the SSH connections open now.
export function readScan(platform, stdout, now) {
  const cut = /^@@\r?$/m.exec(stdout);
  if (!cut) throw new Error("the process list could not be read");
  const windows = platform === "windows";
  const second = stdout.slice(cut.index + cut[0].length);
  const all = processes(stdout.slice(0, cut.index), (text) => {
    if (windows) return Number(text) || null;
    const ms = elapsedMs(text);
    return ms === null ? null : now - ms;
  });

  const details = new Map();
  if (!windows) {
    for (const line of second.split(/\r?\n/)) {
      const [pid, verb, address] = line.trim().split(/\s+/);
      if (address) details.set(pid, { verb, address: address === "-" ? null : plain(address) });
    }
  }

  const clients = [], sshds = new Set();
  for (const p of all.values()) {
    if (!isCore(p.name)) continue;
    const above = sshdsAbove(all, p);
    if (!above.length || (!windows && details.get(p.pid)?.verb !== "connect")) continue;
    above.forEach((pid) => sshds.add(pid));
    clients.push({ pid: p.pid, address: details.get(p.pid)?.address ?? null, started: p.started });
  }
  clients.sort((a, b) => (a.started ?? 0) - (b.started ?? 0) || Number(a.pid) - Number(b.pid));

  let maybe = [];
  if (windows && clients.length) {
    // One sshd holds every connection, so a client's address is certain only if there is just one.
    maybe = [...new Set(farEnds(second, sshds))].sort();
    if (maybe.length === 1) {
      clients.forEach((c) => { c.address = maybe[0]; });
      maybe = [];
    }
  }
  return { clients, maybe };
}

const two = (n) => String(n).padStart(2, "0");

export function since(started, now) {
  if (!started) return "";
  const a = new Date(started), b = new Date(now);
  const day = a.toDateString() === b.toDateString() ? "" : `${a.getFullYear()}-${two(a.getMonth() + 1)}-${two(a.getDate())} `;
  return `since ${day}${two(a.getHours())}:${two(a.getMinutes())}`;
}

// The indicator's tooltip. `names` are the person's own names for addresses.
export function describe({ clients, maybe }, names, now) {
  const named = (address) => (names?.[address] ? `${names[address]} (${address})` : address);
  const list = clients.map((c) => [c.address ? named(c.address) : "unknown address", since(c.started, now)].filter(Boolean).join(" "));
  const open = maybe.length ? ` · open SSH connections: ${maybe.map(named).join(", ")}` : "";
  return `Herdr connected from ${list.join(", ")}${open}`;
}
