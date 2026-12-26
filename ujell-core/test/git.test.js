import { test } from "node:test";
import { strict as assert } from "node:assert";
import { parseGit, readGit } from "../git.js";

test("reads a folder's branch, changes and commits to push or pull", () => {
  const text = ["# branch.oid 1", "# branch.head main", "# branch.upstream origin/main", "# branch.ab +1 -12",
    "1 .M N... 1 1 1 1 1 a.js", "2 R. N... 1 1 1 1 1 R100 b.js\tc.js", "? d.js", "u UU N... 1 1 1 1 1 1 1 e.js", ""].join("\r\n");
  assert.deepEqual(parseGit(text), { branch: "main", upstream: true, ahead: 1, behind: 12, changes: 3, conflicts: 1 });
  assert.deepEqual(parseGit("# branch.oid (initial)\n# branch.head (detached)\n"),
    { branch: "(detached)", upstream: false, ahead: 0, behind: 0, changes: 0, conflicts: 0 });
});

test("asks the machine the folder is on; without a repository or git there is nothing", async () => {
  const seen = [];
  const exec = async (command, args, options) => { seen.push([command, args[0], options.cwd, options.on]); return { code: 0, stdout: "# branch.head fix/it\n" }; };
  assert.equal((await readGit(exec, "/work", "box")).branch, "fix/it");
  assert.deepEqual(seen, [["git", "--no-optional-locks", "/work", "box"]]);
  assert.equal(await readGit(async () => ({ code: 128, stdout: "", stderr: "" }), "/work"), null);
  assert.equal(await readGit(async () => { throw new Error("no such folder"); }, "/gone"), null);
});
