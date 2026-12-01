// Keyboard shortcuts and the legend that lists them with the status colors.
import { STATUSES } from "./plan.mjs";
import { el, statusInfo } from "./dom.mjs";
import { renderMarkdown } from "./markdown.mjs";

// One list for the key handler and the legend, so they never disagree.
// `key` and `shift` match a single key press; entries without `key` are matched in keyAction.
export const KEYS = [
  { keys: ["S"], key: "s", action: "select", label: "Tick or untick the card under the mouse" },
  { keys: ["Shift", "S"], key: "s", shift: true, action: "selectRange", label: "Tick every card from the last ticked one" },
  { keys: ["A"], key: "a", action: "selectAll", label: "Tick all visible cards, again to untick them" },
  { keys: ["Esc"], action: "clear", label: "Clear the selection, or close a menu or this legend" },
  { keys: ["E"], key: "e", action: "toggleOpen", label: "Open or close the card" },
  { keys: ["Shift", "E"], key: "e", shift: true, action: "toggleAll", label: "Open all cards, or close all when all are open" },
  { keys: ["D"], key: "d", action: "menu", label: "Change the card's status" },
  { keys: ["M"], key: "m", action: "bulkBar", label: "Go to the bulk bar of ticked cards; arrow keys pick a button, Enter presses it, Esc goes back" },
  { keys: ["1"], action: "filter", label: "Show all cards" },
  { keys: ["2–5"], action: "filter", label: "Pick a status filter, in the order shown" },
  { keys: ["Q"], key: "q", action: "prevPlan", label: "Previous plan in the list" },
  { keys: ["W"], key: "w", action: "nextPlan", label: "Next plan in the list" },
  { keys: ["G"], key: "g", action: "branchPlan", label: "The current branch's plan" },
  { keys: ["B"], key: "b", action: "nextBlocked", label: "Next blocked card" },
  { keys: ["Ctrl", "Z"], action: "undo", label: "Undo your last move" },
  { keys: ["?"], action: "legend", label: "Show this legend" },
];

// Who sets each status, for the legend.
const SET_BY = {
  "not started": "/plan writes new items",
  todo: "you approve",
  doing: "/build is on it",
  done: "/build finished",
  "verified not human verified": "/verify <target branch>",
  verified: "you sign off",
  "verified human skipped": "you skip the hand test",
  blocked: "/plan has questions",
};

// Fields where letters are typed; checkboxes and buttons are not.
function isTypingField(target) {
  if (!target?.tagName) return false;
  if (target.isContentEditable || ["TEXTAREA", "SELECT"].includes(target.tagName)) return true;
  return target.tagName === "INPUT" && !["checkbox", "radio", "button"].includes(target.type);
}

// The action for a key press ({ action, n?, step? }), or null when the key is not a shortcut right now.
// inBulk: focus is inside the bulk bar, where the arrow keys move between its buttons.
export function keyAction(event, { menuOpen = false, legendOpen = false, inBulk = false } = {}) {
  if (event.key === "Escape") {
    if (menuOpen || legendOpen) return null;
    return { action: inBulk ? "leaveBulk" : "clear" };
  }
  if (menuOpen || legendOpen || isTypingField(event.target)) return null;
  const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
  if (step) return inBulk ? { action: "bulkStep", step } : null;
  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
  if (event.ctrlKey || event.metaKey) return key === "z" && !event.shiftKey && !event.altKey ? { action: "undo" } : null;
  if (event.altKey) return null;
  if (key === "?") return { action: "legend" };
  if (/^[1-5]$/.test(key)) return { action: "filter", n: Number(key) };
  const match = KEYS.find((entry) => entry.key === key && Boolean(entry.shift) === event.shiftKey);
  return match ? { action: match.action } : null;
}

const keyCaps = (keys) => el("span", { class: "keys" }, keys.map((key) => el("kbd", { class: "kbd" }, key)));

const TABS = [
  { id: "keys", label: "Keys" },
  { id: "statuses", label: "Statuses" },
  { id: "readme", label: "README" },
  { id: "author", label: "Author" },
];
let lastTab = "keys"; // the legend reopens on the tab used last, while the page stays open
let readmeText; // undefined until fetched; null when the server has none

function keysPanel() {
  return [
    el("p", { class: "label" }, "Keys act on the card under the mouse, or the focused card."),
    el("ul", { class: "legend-list" }, KEYS.map((entry) => el("li", {}, keyCaps(entry.keys), el("span", {}, entry.label)))),
  ];
}

function statusesPanel() {
  return [
    el("p", { class: "label" }, "Each status, and who sets it."),
    el("ul", { class: "legend-list statuses" }, STATUSES.map((status) => {
      const info = statusInfo(status.name);
      return el("li", {},
        el("span", { class: `pill ${info.css}` }, el("span", { class: "icon", "aria-hidden": "true" }, info.icon), el("span", { class: "name" }, info.label)),
        el("span", {}, SET_BY[status.name]));
    })),
  ];
}

// README images load from this server: a src ending in planui/logo/<file> becomes /logo/<file>.
export function readmeImageSrc(src) {
  const file = src.match(/(?:^|\/)planui\/logo\/([\w.-]+)$/)?.[1];
  return file ? `/logo/${file}` : null;
}

async function readmePanel(panel) {
  if (readmeText === undefined) {
    panel.replaceChildren(el("p", { class: "label" }, "Loading the guide…"));
    try {
      const res = await fetch("/api/readme");
      readmeText = res.ok ? await res.text() : null;
    } catch {
      return panel.replaceChildren(el("p", { class: "label" }, "Can't reach the plans server."));
    }
  }
  if (lastTab !== "readme") return; // the user moved to another tab meanwhile
  panel.replaceChildren(readmeText === null ? el("p", { class: "label" }, "No README found.") : renderMarkdown(readmeText, { imageSrc: readmeImageSrc }));
}

const AUTHOR_LINKS = [
  { label: "Portfolio", href: "https://subhasish-portfolio.vercel.app" },
  { label: "GitHub", href: "https://github.com/subhasishdasfreelance" },
  { label: "LinkedIn", href: "https://www.linkedin.com/in/subhasish-das-660a831b2" },
];

function authorPanel() {
  return el("div", { class: "author" },
    el("h3", { class: "title author-name" }, "Subhasish Das"),
    el("p", { class: "label" }, "Lead Developer"),
    el("p", {}, "11+ years of full-stack work with Next.js, React, TypeScript, Node.js and Python."),
    el("p", {}, "Builds production software with a spec-driven flow in Claude Code (PRD, plan, build, verify), the same flow specflow brings to any project."),
    el("div", { class: "author-links" }, AUTHOR_LINKS.map((link) =>
      el("a", { class: "btn-ghost", href: link.href, target: "_blank", rel: "noopener noreferrer" }, link.label))));
}

// Fill the legend dialog: a header with tabs (Keys, Statuses, README, Author) and one scrolling panel.
export function renderLegend(dialog) {
  const panel = el("div", { class: "legend-panel", role: "tabpanel", id: "legend-panel" });
  const tabs = TABS.map((tab) => el("button", {
    type: "button",
    role: "tab",
    id: `legend-tab-${tab.id}`,
    "aria-controls": "legend-panel",
    onclick: () => show(tab.id),
    onkeydown: (event) => {
      const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
      if (!step) return;
      event.preventDefault();
      const next = TABS[(TABS.findIndex((t) => t.id === tab.id) + step + TABS.length) % TABS.length];
      show(next.id);
      dialog.querySelector(`#legend-tab-${next.id}`).focus();
    },
  }, tab.label));

  function show(id) {
    lastTab = id;
    for (const [i, button] of tabs.entries()) {
      const active = TABS[i].id === id;
      button.setAttribute("aria-selected", String(active));
      button.tabIndex = active ? 0 : -1;
      button.autofocus = active;
    }
    panel.setAttribute("aria-labelledby", `legend-tab-${id}`);
    panel.scrollTop = 0;
    if (id === "readme") readmePanel(panel);
    else if (id === "author") panel.replaceChildren(authorPanel());
    else panel.replaceChildren(...(id === "keys" ? keysPanel() : statusesPanel()));
  }

  dialog.replaceChildren(
    el("div", { class: "legend-head" },
      el("h2", { class: "title", id: "legend-title" }, "Help"),
      el("div", { class: "tabs", role: "tablist", "aria-label": "Help" }, tabs),
      el("button", { type: "button", class: "btn-icon", "aria-label": "Close", onclick: () => dialog.close() }, "✕")),
    panel);
  show(lastTab);
  dialog.onclick = (event) => {
    if (event.target === dialog) dialog.close(); // a click on the backdrop
  };
}
