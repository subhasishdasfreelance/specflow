import { test } from "node:test";
import assert from "node:assert/strict";
import { planTitle } from "./plan-view.mjs";

test("planTitle uses the plan's title when it has one", () => {
  assert.equal(planTitle("feature/plans-ui.json", { title: "Plans UI" }), "Plans UI");
});

test("planTitle falls back to the file name", () => {
  assert.equal(planTitle("feature/plans-ui.json", { goal: "x" }), "plans ui");
  assert.equal(planTitle("fix/login_page.json", { title: "  " }), "login page");
  assert.equal(planTitle("top.json", null), "top");
});
