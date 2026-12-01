import { test } from "node:test";
import assert from "node:assert/strict";
import { KEYS, keyAction, readmeImageSrc } from "./shortcuts.mjs";

const press = (key, extra = {}) => ({ key, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, target: { tagName: "BODY" }, ...extra });
const action = (event, open) => keyAction(event, open)?.action ?? null;

test("letter keys", () => {
  assert.equal(action(press("s")), "select");
  assert.equal(action(press("S", { shiftKey: true })), "selectRange");
  assert.equal(action(press("a")), "selectAll");
  assert.equal(action(press("e")), "toggleOpen");
  assert.equal(action(press("E", { shiftKey: true })), "toggleAll");
  assert.equal(action(press("d")), "menu");
  assert.equal(action(press("q")), "prevPlan");
  assert.equal(action(press("w")), "nextPlan");
  assert.equal(action(press("g")), "branchPlan");
  assert.equal(action(press("b")), "nextBlocked");
  assert.equal(action(press("m")), "bulkBar");
  assert.equal(action(press("k")), null);
  assert.equal(action(press("A", { shiftKey: true })), null);
});

test("number keys pick a filter", () => {
  assert.deepEqual(keyAction(press("1")), { action: "filter", n: 1 });
  assert.deepEqual(keyAction(press("5")), { action: "filter", n: 5 });
  assert.equal(keyAction(press("6")), null);
});

test("Ctrl+Z and Meta+Z undo; other Ctrl, Meta and Alt keys are left to the browser", () => {
  assert.equal(action(press("z", { ctrlKey: true })), "undo");
  assert.equal(action(press("z", { metaKey: true })), "undo");
  assert.equal(action(press("Z", { ctrlKey: true, shiftKey: true })), null);
  assert.equal(action(press("s", { ctrlKey: true })), null);
  assert.equal(action(press("z")), null);
  assert.equal(action(press("s", { altKey: true })), null);
});

test("? opens the legend and Escape clears", () => {
  assert.equal(action(press("?", { shiftKey: true })), "legend");
  assert.equal(action(press("Escape")), "clear");
});

test("in the bulk bar the arrows step between buttons and Escape goes back", () => {
  const inBulk = { inBulk: true };
  assert.deepEqual(keyAction(press("ArrowLeft"), inBulk), { action: "bulkStep", step: -1 });
  assert.deepEqual(keyAction(press("ArrowRight"), inBulk), { action: "bulkStep", step: 1 });
  assert.equal(action(press("Escape"), inBulk), "leaveBulk");
  assert.equal(action(press("ArrowLeft")), null);
  assert.equal(action(press("ArrowRight")), null);
  assert.equal(action(press("Escape")), "clear");
});

test("keys are off while a menu or the legend is open, or while typing", () => {
  for (const open of [{ menuOpen: true }, { legendOpen: true }]) {
    assert.equal(action(press("s"), open), null);
    assert.equal(action(press("z", { ctrlKey: true }), open), null);
    assert.equal(action(press("Escape"), open), null);
  }
  assert.equal(action(press("s", { target: { tagName: "INPUT", type: "text" } })), null);
  assert.equal(action(press("s", { target: { tagName: "TEXTAREA" } })), null);
  assert.equal(action(press("s", { target: { tagName: "INPUT", type: "checkbox" } })), "select");
});

test("every key in the list has a label for the legend", () => {
  for (const entry of KEYS) assert.ok(entry.keys.length && entry.label, entry.action);
});

test("README logo images load from this server; other images don't load", () => {
  const raw = "https://raw.githubusercontent.com/subhasishdasfreelance/specflow/main/planui/logo/specflow-logo-dark.svg";
  assert.equal(readmeImageSrc(raw), "/logo/specflow-logo-dark.svg");
  assert.equal(readmeImageSrc("planui/logo/specflow-logo-light.svg"), "/logo/specflow-logo-light.svg");
  assert.equal(readmeImageSrc("https://example.com/cat.png"), null);
});
