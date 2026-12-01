import { test } from "node:test";
import assert from "node:assert/strict";
import { STATUSES, allowedMoves, applyChanges, statusRank, summary, undoChanges } from "./plan.mjs";

function item(status, text, extra = {}) {
  return { status, text, files: ["src/app.js"], changes: ["Detail."], ...extra };
}

function planText(...items) {
  return JSON.stringify({ goal: "Users log in 🔐.", items }, null, 2) + "\n";
}

const moves = (it) => allowedMoves(it).map((move) => move.to);

test("allowed moves per status", () => {
  assert.deepEqual(moves(item("not started", "a")), ["todo"]);
  assert.deepEqual(moves(item("todo", "a")), ["not started"]);
  assert.deepEqual(moves(item("blocked", "a", { questions: ["Why?"] })), []);
  assert.deepEqual(moves(item("done", "a")), ["verified"]);
  assert.deepEqual(moves(item("verified not human verified", "a")), ["verified", "verified human skipped"]);
  assert.deepEqual(moves(item("verified", "a")), ["done"]);
  assert.deepEqual(moves(item("verified human skipped", "a")), ["verified not human verified"]);
  assert.deepEqual(moves(item("doing", "a")), []);
});

test("undo moves are marked", () => {
  assert.equal(allowedMoves(item("todo", "a")).find((m) => m.to === "not started").undo, true);
  assert.equal(allowedMoves(item("verified", "a"))[0].undo, true);
  assert.equal(allowedMoves(item("verified human skipped", "a"))[0].undo, true);
  assert.equal(allowedMoves(item("not started", "a"))[0].undo, undefined);
});

test("a change sets only the status, keeps emoji and the file format", () => {
  const before = planText(item("not started", "Log in ✅"), item("done", "Log out"));
  const result = applyChanges(before, [
    { index: 0, text: "Log in ✅", from: "not started", to: "todo" },
    { index: 1, text: "Log out", from: "done", to: "verified" },
  ]);
  assert.equal(result.conflict, undefined);
  assert.ok(result.text.includes("🔐") && result.text.includes("✅"));
  assert.ok(result.text.endsWith("}\n"));
  const changed = before.split("\n").filter((line, i) => line !== result.text.split("\n")[i]);
  assert.deepEqual(changed, ['      "status": "not started",', '      "status": "done",']);
});

test("a conflict when the item text or status changed", () => {
  const text = planText(item("todo", "Log in"));
  assert.match(applyChanges(text, [{ index: 0, text: "Log out", from: "todo", to: "not started" }]).conflict, /changed/);
  assert.match(applyChanges(text, [{ index: 0, text: "Log in", from: "not started", to: "todo" }]).conflict, /changed/);
  assert.match(applyChanges(text, [{ index: 3, text: "Log in", from: "todo", to: "not started" }]).conflict, /changed/);
});

test("a refused move changes nothing", () => {
  const text = planText(item("not started", "Log in"), item("doing", "Log out"));
  const result = applyChanges(text, [
    { index: 0, text: "Log in", from: "not started", to: "todo" },
    { index: 1, text: "Log out", from: "doing", to: "done" },
  ]);
  assert.match(result.conflict, /can't move from doing to done/);
  assert.equal(result.text, undefined);
});

test("invalid JSON is a conflict", () => {
  assert.match(applyChanges("{", []).conflict, /not valid JSON/);
});

test("every label is the exact status name", () => {
  for (const status of STATUSES) assert.equal(status.label, status.name);
});

test("summary counts items per status", () => {
  const counts = summary(JSON.parse(planText(item("todo", "a"), item("todo", "b"), item("blocked", "c"))));
  assert.deepEqual(Object.keys(counts), STATUSES.map((s) => s.name));
  assert.equal(counts.todo, 2);
  assert.equal(counts.blocked, 1);
  assert.equal(counts.done, 0);
});

test("undoChanges turns a move around", () => {
  const plan = JSON.parse(planText(item("todo", "a"), item("todo", "b")));
  const moved = [0, 1].map((index) => ({ index, text: plan.items[index].text, from: "not started", to: "todo" }));
  assert.deepEqual(undoChanges(moved, plan), [
    { index: 0, text: "a", from: "todo", to: "not started" },
    { index: 1, text: "b", from: "todo", to: "not started" },
  ]);
});

test("undoChanges sends verified back to done when the old status is not allowed", () => {
  const plan = JSON.parse(planText(item("verified", "a")));
  const moved = [{ index: 0, text: "a", from: "verified not human verified", to: "verified" }];
  assert.deepEqual(undoChanges(moved, plan), [{ index: 0, text: "a", from: "verified", to: "done" }]);
});

test("undoChanges leaves out items that changed meanwhile", () => {
  const plan = JSON.parse(planText(item("doing", "a"), item("todo", "renamed")));
  const moved = [
    { index: 0, text: "a", from: "not started", to: "todo" },
    { index: 1, text: "b", from: "not started", to: "todo" },
  ];
  assert.deepEqual(undoChanges(moved, plan), []);
});

test("statuses are in order of importance, unknown ones last", () => {
  assert.deepEqual(STATUSES.map((status) => status.name), [
    "not started", "blocked", "todo", "doing", "done", "verified not human verified", "verified", "verified human skipped",
  ]);
  assert.equal(statusRank("not started"), 0);
  assert.equal(statusRank("verified human skipped"), 7);
  assert.equal(statusRank("Planned"), 8);
});
