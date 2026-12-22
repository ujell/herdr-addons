import { test } from "node:test";
import { strict as assert } from "node:assert";
import { command, describe, elapsedMs, readScan, since } from "../scan.js";

const NOW = new Date(2026, 0, 15, 14, 30, 0).getTime();

const LINUX = `      1       0  1-00:00:00 systemd
   1925       1    02:00:00 sshd
   2537    1925       30:00 sshd-session
   2574    2537       30:00 sshd-session
   2575    2574       30:00 herdr-core
   2649       1       30:00 herdr-core
   3000       1       50:00 herdr-app
   3001    3000       50:00 herdr-core
@@
2575 connect 192.0.2.10
2649 - 192.0.2.10
3001 connect -
`;

test("Linux: counts the connection under sshd, not the server or the local window's", () => {
  assert.deepEqual(readScan("linux", LINUX, NOW), {
    clients: [{ pid: "2575", address: "192.0.2.10", started: NOW - 30 * 60000 }], maybe: [],
  });
});

test("Linux: another herdr-core command over SSH is not a connection", () => {
  assert.equal(readScan("linux", LINUX.replace("2575 connect", "2575 -"), NOW).clients.length, 0);
});

test("macOS: programs are full paths, with spaces", () => {
  const out = `  100     1 01:00 /usr/sbin/sshd
  101   100 01:00 /usr/libexec/sshd-session
  102   101 01:00 /Users/alice/Herdr Core.app/Contents/MacOS/herdr-core
  774     1 01:00 /Applications/Herdr.app/Contents/MacOS/Herdr
  872   774 01:00 /Users/alice/.local/bin/herdr-core
@@
102 connect ::ffff:192.0.2.11
872 connect -
`;
  assert.deepEqual(readScan("macos", out, NOW).clients.map((c) => [c.pid, c.address]), [["102", "192.0.2.11"]]);
});

const windows = (rows, extra = "") => `2076 1428 1000 services.exe
13480 2076 2000 sshd.exe
24964 13480 3000 sshd-session.exe
20544 24964 3000 cmd.exe
3272 20544 4000 herdr-core.exe
5116 1 1000 herdr-app.exe
16196 5116 1000 herdr-core.exe
16916 16196 1000 herdr-core.exe
${extra}@@

  Proto  Local Address          Foreign Address        State           PID
  TCP    0.0.0.0:22             0.0.0.0:0              LISTENING       13480
  TCP    [::]:22                [::]:0                 LISTENING       13480
  TCP    192.0.2.1:3389         192.0.2.99:5000        ESTABLISHED     900
${rows}`.replaceAll("\n", "\r\n");

test("Windows: takes the address from sshd's only connection, whatever the state is called", () => {
  const out = windows("  TCP    192.0.2.1:22           192.0.2.10:64490       HERGESTELLT     13480\n");
  assert.deepEqual(readScan("windows", out, NOW), { clients: [{ pid: "3272", address: "192.0.2.10", started: 4000 }], maybe: [] });
});

test("Windows: doesn't guess which address is whose", () => {
  const out = windows(`  TCP    192.0.2.1:22           192.0.2.10:64490       ESTABLISHED     13480
  TCP    [2001:db8::1]:22       [2001:db8::2]:64491    ESTABLISHED     13480
`, "3300 24964 5000 herdr-core.exe\n");
  const found = readScan("windows", out, NOW);
  assert.deepEqual(found.clients.map((c) => c.address), [null, null]);
  assert.deepEqual(found.maybe, ["192.0.2.10", "2001:db8::2"]);
});

test("a server started by a connection is not a second connection", () => {
  assert.equal(readScan("windows", windows("", "3400 3272 5000 herdr-core.exe\n"), NOW).clients.length, 1);
});

test("a loop of reused process ids ends", () => {
  assert.equal(readScan("windows", "1 2 0 herdr-core.exe\n2 3 0 a.exe\n3 2 0 b.exe\n@@\n", NOW).clients.length, 0);
});

test("a cut-off scan is an error, not \"nobody\"", () => {
  assert.throws(() => readScan("linux", "1 0 01:00 systemd\n", NOW));
});

test("reads ps's elapsed times", () => {
  assert.equal(elapsedMs("00:05"), 5000);
  assert.equal(elapsedMs("01:00:00"), 3600000);
  assert.equal(elapsedMs("2-01:00:00"), 49 * 3600000);
  assert.equal(elapsedMs("?"), null);
});

test("describes who is connected", () => {
  const started = NOW - 30 * 60000;
  assert.equal(since(started, NOW), "since 14:00");
  assert.equal(since(started, NOW + 86400000), "since 2026-01-15 14:00");
  const clients = [{ pid: "1", address: "192.0.2.10", started }];
  assert.equal(describe({ clients, maybe: [] }, { "192.0.2.10": "laptop" }, NOW), "Herdr connected from laptop (192.0.2.10) since 14:00");
  assert.equal(describe({ clients: [{ pid: "1", address: null, started: null }], maybe: ["192.0.2.10"] }, undefined, NOW),
    "Herdr connected from unknown address · open SSH connections: 192.0.2.10");
});

test("the PowerShell script has no double quotes", () => {
  assert.ok(!command("windows")[1].at(-1).includes('"'));
});

test("the scan runs on this computer", async () => {
  const { spawnSync } = await import("node:child_process");
  const platform = { win32: "windows", darwin: "macos" }[process.platform] ?? "linux";
  const [program, args] = command(platform);
  const r = spawnSync(program, args, { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(Array.isArray(readScan(platform, r.stdout, Date.now()).clients));
});
