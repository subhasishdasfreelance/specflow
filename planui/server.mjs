// The plans UI server: serves the page and reads and writes tickets/ in the project folder.
// Only node: modules, so both Node and Bun run it. Listens on 127.0.0.1 only.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { applyChanges, parsePlan, summary } from "./plan.mjs";

const PAGE_DIR = path.dirname(fileURLToPath(import.meta.url));
const PAGE_FILES = [
  "index.html", "design.html", "app.mjs", "plan.mjs", "dom.mjs", "sidebar.mjs", "plan-view.mjs", "status-menu.mjs",
  "topbar.mjs", "shortcuts.mjs", "markdown.mjs",
  "design.css", "styles.css", "glass.css", "fonts/dm-mono-400.woff2",
  "logo/specflow-logo-light.svg", "logo/specflow-logo-dark.svg", "logo/specflow-logo-light.png", "logo/specflow-logo-dark.png",
];
const TYPES = {
  ".html": "text/html", ".mjs": "text/javascript", ".css": "text/css", ".woff2": "font/woff2",
  ".svg": "image/svg+xml", ".png": "image/png",
};
const DEFAULT_PORT = 4600;
const PORT_TRIES = 20;

// Plan paths under tickets/, relative to it ("feature/login.json"), skipping names that start with "_".
function planPaths(dir, prefix = "") {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const rel = prefix + entry.name;
    if (entry.isDirectory()) return planPaths(path.join(dir, entry.name), `${rel}/`);
    return entry.name.endsWith(".json") && !entry.name.startsWith("_") ? [rel] : [];
  }).sort();
}

function currentBranch(root) {
  const result = spawnSync("git", ["branch", "--show-current"], { cwd: root, encoding: "utf8" });
  return result.status === 0 ? result.stdout.trim() : "";
}

// The full path of a plan under tickets/, or null when the path is outside it or not .json.
function ticketPath(root, rel) {
  const tickets = path.join(root, "tickets");
  const full = path.resolve(tickets, rel || "");
  return rel && rel.endsWith(".json") && full.startsWith(tickets + path.sep) ? full : null;
}

function listPlans(root) {
  const tickets = path.join(root, "tickets");
  if (!fs.existsSync(tickets)) return { hasTickets: false, branch: currentBranch(root), plans: [] };
  const plans = withChangeTimes(tickets, planPaths(tickets))
    .sort((a, b) => b.changedAt - a.changedAt)
    .flatMap(({ rel }) => {
      const text = readIfPresent(path.join(tickets, rel));
      if (text === null) return [];
      const plan = parsePlan(text);
      return [{ path: rel, summary: plan ? summary(plan) : null }];
    });
  return { hasTickets: true, branch: currentBranch(root), plans };
}

// Each plan with its change time, skipping plans deleted since the folder was read.
function withChangeTimes(tickets, rels) {
  return rels.flatMap((rel) => {
    try {
      return [{ rel, changedAt: fs.statSync(path.join(tickets, rel)).mtimeMs }];
    } catch {
      return [];
    }
  });
}

// The file's text, or null when it was deleted meanwhile.
function readIfPresent(file) {
  try {
    return fs.readFileSync(file, "utf8");
  } catch {
    return null;
  }
}

// The guide for the README tab: the project's README-specflow.md (what npx specflow installs),
// or else the package's own README.md. Null when neither exists.
function readme(root) {
  const file = [path.join(root, "README-specflow.md"), path.join(PAGE_DIR, "..", "README.md")].find((f) => fs.existsSync(f));
  return file ? fs.readFileSync(file, "utf8") : null;
}

function send(res, status, body, type = "application/json") {
  res.writeHead(status, {
    "Content-Type": `${type}; charset=utf-8`,
    "Cache-Control": "no-store",
    // No other site may show the page inside a frame.
    "X-Frame-Options": "DENY",
    "Content-Security-Policy": "frame-ancestors 'none'",
  });
  res.end(type === "application/json" ? JSON.stringify(body) : body);
}

function readBody(req) {
  return new Promise((resolve) => {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => resolve(body));
  });
}

function isObject(value) {
  return typeof value === "object" && value !== null;
}

function isValidSave(body) {
  return isObject(body) && typeof body.path === "string" && Array.isArray(body.changes)
    && body.changes.every((change) => isObject(change) && typeof change.index === "number");
}

async function saveStatuses(root, req, res) {
  let body;
  try {
    body = JSON.parse(await readBody(req));
  } catch {
    return send(res, 400, { error: "The request is not valid JSON." });
  }
  const file = isValidSave(body) && ticketPath(root, body.path);
  if (!file) return send(res, 400, { error: "Bad plan path or changes." });
  if (!fs.existsSync(file)) return send(res, 404, { error: "Plan not found." });
  const result = applyChanges(fs.readFileSync(file, "utf8"), body.changes);
  if (result.conflict) return send(res, 409, { error: result.conflict });
  fs.writeFileSync(file, result.text);
  send(res, 200, { text: result.text });
}

// Only the page itself may call the server: the Host header must be this server, not another
// site's name pointed at 127.0.0.1 (DNS rebinding).
function isOwnHost(req) {
  const port = req.socket.localPort;
  return [`localhost:${port}`, `127.0.0.1:${port}`].includes(req.headers.host);
}

function sendServerError(res) {
  send(res, 500, { error: "The server could not do that." });
}

function handle(root, req, res) {
  try {
    route(root, req, res);
  } catch {
    sendServerError(res);
  }
}

function route(root, req, res) {
  if (!isOwnHost(req)) return send(res, 403, { error: "Forbidden host." });
  const url = new URL(req.url, "http://localhost");
  if (req.method === "POST" && url.pathname === "/api/status") {
    // A JSON body makes browsers run their cross-site check first, so other sites can't post.
    if (!(req.headers["content-type"] || "").startsWith("application/json")) {
      return send(res, 415, { error: "Send JSON." });
    }
    return saveStatuses(root, req, res).catch(() => sendServerError(res));
  }
  if (req.method !== "GET") return send(res, 404, { error: "Not found." });
  if (url.pathname === "/api/plans") return send(res, 200, listPlans(root));
  if (url.pathname === "/api/readme") {
    const text = readme(root);
    return text === null ? send(res, 404, { error: "No README found." }) : send(res, 200, text, "text/plain");
  }
  if (url.pathname === "/api/plan") {
    const file = ticketPath(root, url.searchParams.get("path"));
    if (!file) return send(res, 400, { error: "Bad plan path." });
    if (!fs.existsSync(file)) return send(res, 404, { error: "Plan not found." });
    return send(res, 200, fs.readFileSync(file, "utf8"), "text/plain");
  }
  const name = { "/": "index.html", "/design": "design.html" }[url.pathname] ?? url.pathname.slice(1);
  if (!PAGE_FILES.includes(name)) return send(res, 404, { error: "Not found." });
  send(res, 200, fs.readFileSync(path.join(PAGE_DIR, name)), TYPES[path.extname(name)]);
}

export function createServer(root) {
  return http.createServer((req, res) => handle(root, req, res));
}

// Start on PORT (or 4600), moving to the next port while it is busy, and print the link.
// Resolves with the link once the server is listening.
export function start(root) {
  const first = Number(process.env.PORT) || DEFAULT_PORT;
  const server = createServer(root);
  let port = first;
  server.on("error", (error) => {
    if (error.code !== "EADDRINUSE" || port >= first + PORT_TRIES - 1) throw error;
    port += 1;
    server.listen(port, "127.0.0.1");
  });
  return new Promise((resolve) => {
    server.on("listening", () => {
      const branch = currentBranch(root);
      const plan = branch && ticketPath(root, `${branch}.json`);
      const query = plan && fs.existsSync(plan) ? `?plan=${branch}.json` : "";
      const link = `http://localhost:${port}/${query}`;
      console.log(`Plans UI: ${link}`);
      console.log("Press Ctrl+C to stop.");
      resolve(link);
    });
    server.listen(port, "127.0.0.1");
  });
}
