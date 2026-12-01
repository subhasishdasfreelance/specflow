import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import { createServer } from "./server.mjs";

const PLAN = JSON.stringify({
  goal: "Users log in.",
  items: [{ status: "not started", text: "Log in", files: ["src/login.js"], changes: ["Add login."] }],
}, null, 2) + "\n";

let root, server, base;

before(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "planui-"));
  fs.mkdirSync(path.join(root, "tickets", "feature"), { recursive: true });
  fs.writeFileSync(path.join(root, "tickets", "feature", "login.json"), PLAN);
  fs.writeFileSync(path.join(root, "tickets", "_draft.json"), "{}");
  fs.writeFileSync(path.join(root, "secret.json"), "{}");
  server = createServer(root);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => {
  server.close();
  fs.rmSync(root, { recursive: true, force: true });
});

function save(changes, planPath = "feature/login.json") {
  return fetch(`${base}/api/status`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ path: planPath, changes }),
  });
}

test("lists plans with their summary, skipping names that start with an underscore", async () => {
  const body = await (await fetch(`${base}/api/plans`)).json();
  assert.equal(body.hasTickets, true);
  assert.deepEqual(body.plans.map((p) => p.path), ["feature/login.json"]);
  assert.equal(body.plans[0].summary["not started"], 1);
});

test("lists the most recently changed plan first", async () => {
  const recent = fs.mkdtempSync(path.join(os.tmpdir(), "planui-recent-"));
  fs.mkdirSync(path.join(recent, "tickets", "feature"), { recursive: true });
  for (const [name, seconds] of [["feature/a-old.json", 1000], ["feature/b-new.json", 2000]]) {
    const file = path.join(recent, "tickets", name);
    fs.writeFileSync(file, PLAN);
    fs.utimesSync(file, seconds, seconds);
  }
  const other = createServer(recent);
  await new Promise((resolve) => other.listen(0, "127.0.0.1", resolve));
  const body = await (await fetch(`http://127.0.0.1:${other.address().port}/api/plans`)).json();
  other.close();
  fs.rmSync(recent, { recursive: true, force: true });
  assert.deepEqual(body.plans.map((p) => p.path), ["feature/b-new.json", "feature/a-old.json"]);
});

test("reads a plan", async () => {
  const res = await fetch(`${base}/api/plan?path=feature/login.json`);
  assert.equal(res.status, 200);
  assert.equal(await res.text(), fs.readFileSync(path.join(root, "tickets/feature/login.json"), "utf8"));
  assert.equal((await fetch(`${base}/api/plan?path=feature/none.json`)).status, 404);
});

test("refuses paths outside tickets/ or not ending in .json", async () => {
  assert.equal((await fetch(`${base}/api/plan?path=../secret.json`)).status, 400);
  assert.equal((await fetch(`${base}/api/plan?path=feature/login.md`)).status, 400);
  assert.equal((await save([], "../secret.json")).status, 400);
});

test("saves a status change and only the status", async () => {
  const res = await save([{ index: 0, text: "Log in", from: "not started", to: "todo" }]);
  assert.equal(res.status, 200);
  const text = fs.readFileSync(path.join(root, "tickets/feature/login.json"), "utf8");
  assert.equal(text, PLAN.replace('"not started"', '"todo"'));
});

test("returns 409 when the file changed underneath", async () => {
  const res = await save([{ index: 0, text: "Log in", from: "not started", to: "todo" }]);
  assert.equal(res.status, 409);
  assert.match((await res.json()).error, /changed/);
});

test("serves the page files and nothing else", async () => {
  assert.equal((await fetch(`${base}/plan.mjs`)).headers.get("content-type"), "text/javascript; charset=utf-8");
  assert.equal((await fetch(`${base}/server.mjs`)).status, 404);
});

test("serves the package README when the project has no README-specflow.md", async () => {
  const res = await fetch(`${base}/api/readme`);
  assert.equal(res.status, 200);
  assert.equal(await res.text(), fs.readFileSync(new URL("../README.md", import.meta.url), "utf8"));
});

test("serves the project's README-specflow.md first", async () => {
  fs.writeFileSync(path.join(root, "README-specflow.md"), "# The project guide\n");
  const res = await fetch(`${base}/api/readme`);
  fs.rmSync(path.join(root, "README-specflow.md"));
  assert.equal(await res.text(), "# The project guide\n");
});

test("serves the design page at /design", async () => {
  const res = await fetch(`${base}/design`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type"), /^text\/html/);
  assert.match(await res.text(), /Design system/);
});

test("reports a folder without tickets/", async () => {
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), "planui-empty-"));
  const other = createServer(empty);
  await new Promise((resolve) => other.listen(0, "127.0.0.1", resolve));
  const body = await (await fetch(`http://127.0.0.1:${other.address().port}/api/plans`)).json();
  other.close();
  fs.rmSync(empty, { recursive: true, force: true });
  assert.equal(body.hasTickets, false);
  assert.deepEqual(body.plans, []);
});

test("refuses a request with another site's Host header", async () => {
  const status = await new Promise((resolve) => {
    http.get(`${base}/api/plans`, { headers: { Host: "evil.example" } }, (res) => resolve(res.statusCode));
  });
  assert.equal(status, 403);
});

test("refuses a status change that is not sent as JSON", async () => {
  const res = await fetch(`${base}/api/status`, {
    method: "POST",
    headers: { "Content-Type": "text/plain" },
    body: JSON.stringify({ path: "feature/login.json", changes: [] }),
  });
  assert.equal(res.status, 415);
});

function post(body) {
  return fetch(`${base}/api/status`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function assertStillServing() {
  assert.equal((await fetch(`${base}/api/plans`)).status, 200);
}

test("refuses a status change with a badly shaped body and keeps serving", async () => {
  for (const body of [null, { path: 42, changes: [] }, { path: "feature/login.json", changes: [null] }]) {
    assert.equal((await post(body)).status, 400);
    await assertStillServing();
  }
});

test("answers 500 when the plan path is a folder and keeps serving", async () => {
  fs.mkdirSync(path.join(root, "tickets", "folder.json"));
  const res = await save([], "folder.json");
  fs.rmdirSync(path.join(root, "tickets", "folder.json"));
  assert.equal(res.status, 500);
  await assertStillServing();
});

test("forbids showing the page or the API inside a frame", async () => {
  for (const url of [`${base}/`, `${base}/api/plans`]) {
    const res = await fetch(url);
    assert.equal(res.headers.get("x-frame-options"), "DENY");
    assert.equal(res.headers.get("content-security-policy"), "frame-ancestors 'none'");
  }
});

test("serves the logo files with image types", async () => {
  const svg = await fetch(`${base}/logo/specflow-logo-light.svg`);
  assert.equal(svg.status, 200);
  assert.match(svg.headers.get("content-type"), /^image\/svg\+xml/);
  const png = await fetch(`${base}/logo/specflow-logo-dark.png`);
  assert.equal(png.status, 200);
  assert.match(png.headers.get("content-type"), /^image\/png/);
});
