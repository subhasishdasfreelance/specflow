import { test } from "node:test";
import assert from "node:assert/strict";
import { groupByFolder, progressText } from "./sidebar.mjs";

test("progressText counts verified and verified human skipped out of all", () => {
  assert.equal(progressText({ "not started": 10, todo: 3, verified: 3, "verified human skipped": 1 }), "4/17");
});

test("progressText treats a missing status as 0, never NaN", () => {
  assert.equal(progressText({ "not started": 1, skipped: 2 }), "0/3");
});

test("groupByFolder keeps folders and their plans in the order they arrive", () => {
  const groups = groupByFolder([{ path: "fix/b.json" }, { path: "feature/a.json" }, { path: "fix/c.json" }]);
  assert.deepEqual(groups.map(([folder, plans]) => [folder, plans.map((p) => p.path)]), [
    ["fix/", ["fix/b.json", "fix/c.json"]],
    ["feature/", ["feature/a.json"]],
  ]);
});
