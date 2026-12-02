// The plans page: loads the plan list and the open plan, polls for changes, and renders.
import { STATUSES, parsePlan, statusRank, summary, undoChanges } from "./plan.mjs";
import { el } from "./dom.mjs";
import { planHref, renderSidebar } from "./sidebar.mjs";
import { renderPlan } from "./plan-view.mjs";
import { menuIsOpen, onMenuClose, postChanges, renderBulkBar, setStatuses, toast } from "./status-menu.mjs";
import { applyTheme, renderTopbar, savedTheme } from "./topbar.mjs";
import { keyAction, renderLegend } from "./shortcuts.mjs";

const POLL_MS = 1000;
const MOTION_MS = 180; // --dur in design.css: how long a card takes to close or glide
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const sidebar = document.getElementById("sidebar");
const main = document.getElementById("main");
const bulk = document.getElementById("bulk");
const legend = document.getElementById("legend");

const state = {
  listText: null, // the last /api/plans response, to spot changes
  list: null, // { hasTickets, branch, plans: [{ path, summary }] }
  urlPlan: null, // the plan query parameter, if any
  path: null, // the open plan, relative to tickets/
  text: undefined, // the open plan's file text; null when the file is missing
  plan: null, // the last plan that could be read
  error: false, // the file text can't be read as a plan right now
  offline: false, // the server can't be reached
  filter: "all",
  open: new Set(), // texts of the items whose details are open
  selected: new Set(), // texts of the selected items
  flash: new Set(), // texts of the items whose status just changed
  justOpened: new Set(), // texts of the cards opening now, so their details slide in once
  closing: new Set(), // texts of the cards sliding closed
  justTicked: new Set(), // texts of the items just ticked, so their checkbox pops once
  glide: false, // statuses changed: cards glide to their new place on the next render
  anchor: null, // the index last clicked, for shift-click ranges
  current: null, // the index of the card under the mouse or holding focus; keys act on it
  lastMove: null, // the changes of the user's last move, for Ctrl+Z
  renderHeld: false, // a render was skipped while a status menu was open
  beforeBulk: null, // the element that had focus before M moved it to the bulk bar
};

// The indexes of the cards on screen, in screen order: grouped by status under "all", in plan order within a status.
function visibleIndexes() {
  const items = state.plan?.items ?? [];
  const indexes = items.map((_, i) => i);
  if (state.filter !== "all") return indexes.filter((i) => items[i].status === state.filter);
  return indexes.sort((a, b) => statusRank(items[a].status) - statusRank(items[b].status) || a - b);
}

function selectedEntries() {
  return (state.plan?.items ?? []).flatMap((item, index) => (state.selected.has(item.text) ? [{ index, item }] : []));
}

// Take in new file text: keep the last good plan when it can't be read, and note changed statuses.
function takeText(text) {
  state.text = text;
  const plan = text === null ? null : parsePlan(text);
  state.error = text !== null && !plan;
  if (!plan) {
    if (text === null) state.plan = null;
    return;
  }
  const before = new Map((state.plan?.items ?? []).map((item) => [item.text, item.status]));
  for (const item of plan.items) {
    if (before.has(item.text) && before.get(item.text) !== item.status) state.flash.add(item.text);
  }
  state.glide = state.flash.size > 0;
  const texts = new Set(plan.items.map((item) => item.text));
  for (const key of state.selected) if (!texts.has(key)) state.selected.delete(key);
  if (state.filter !== "all" && !plan.items.some((item) => item.status === state.filter)) state.filter = "all";
  state.plan = plan;
}

function openPath() {
  return state.urlPlan || (state.list?.branch ? `${state.list.branch}.json` : null);
}

async function refresh() {
  const listText = await (await fetch("/api/plans")).text();
  let changed = listText !== state.listText || state.offline;
  state.offline = false;
  if (listText !== state.listText) {
    state.listText = listText;
    state.list = JSON.parse(listText);
  }
  const path = openPath();
  if (path !== state.path) {
    Object.assign(state, { path, text: undefined, plan: null, error: false, filter: "all", anchor: null, current: null, lastMove: null });
    state.open.clear();
    state.selected.clear();
    changed = true;
  }
  if (path && state.list.hasTickets) {
    const res = await fetch(`/api/plan?path=${encodeURIComponent(path)}`);
    const text = res.ok ? await res.text() : null;
    if (text !== state.text) {
      takeText(text);
      changed = true;
    }
  }
  if (changed) render();
}

async function poll() {
  try {
    await refresh();
  } catch {
    if (!state.offline) {
      state.offline = true;
      render();
    }
  }
  setTimeout(poll, POLL_MS);
}

function openPlan(path) {
  history.pushState(null, "", planHref(path));
  state.urlPlan = path;
  document.body.classList.remove("menu-open");
  refresh();
}

// Take in the text saved by the user's own move. When it empties the filter, follow the items to their new status.
function takeMove(text, to) {
  const filter = state.filter;
  takeText(text);
  if (filter !== "all" && state.filter === "all") state.filter = to;
}

async function changeStatuses(entries, to) {
  const saved = await setStatuses(state.path, entries, to);
  if (saved) {
    takeMove(saved.text, to);
    state.selected.clear();
    state.lastMove = saved.changes;
  } else {
    await refresh();
  }
  render();
}

async function undo() {
  const changes = state.lastMove && state.plan ? undoChanges(state.lastMove, state.plan) : [];
  if (!changes.length) return toast("Nothing to undo.");
  const text = await postChanges(state.path, changes);
  if (text !== null) {
    state.lastMove = null;
    takeMove(text, changes[0].to);
    toast(`${changes.length} moved back`);
  } else {
    await refresh();
  }
  render();
}

function select(index, shift) {
  const visible = visibleIndexes();
  const key = state.plan.items[index].text;
  const on = !state.selected.has(key);
  let range = [index];
  if (shift && state.anchor !== null && visible.includes(state.anchor)) {
    const [a, b] = [visible.indexOf(state.anchor), visible.indexOf(index)].sort((x, y) => x - y);
    range = visible.slice(a, b + 1);
  }
  for (const i of range) {
    const text = state.plan.items[i].text;
    if (on) {
      state.selected.add(text);
      state.justTicked.add(text);
    } else {
      state.selected.delete(text);
    }
  }
  state.anchor = index;
  render();
}

const actions = {
  select,
  selectAll() {
    const keys = visibleIndexes().map((i) => state.plan.items[i].text);
    const all = keys.every((key) => state.selected.has(key));
    for (const key of keys) {
      if (all) state.selected.delete(key);
      else if (!state.selected.has(key)) {
        state.selected.add(key);
        state.justTicked.add(key);
      }
    }
    render();
  },
  setFilter(filter) {
    state.filter = filter;
    render();
  },
  toggleOpen(key) {
    if (state.open.has(key)) return closeCards([key]);
    state.open.add(key);
    state.justOpened.add(key);
    render();
  },
  setAllOpen(open) {
    if (!open) return closeCards([...state.open]);
    for (const key of visibleIndexes().map((i) => state.plan.items[i].text)) {
      if (!state.open.has(key)) state.justOpened.add(key);
      state.open.add(key);
    }
    render();
  },
  setStatus(index, to) {
    changeStatuses([{ index, item: state.plan.items[index] }], to);
  },
};

// Slide the cards' details closed, then drop them.
function closeCards(keys) {
  const finish = () => {
    for (const key of keys) {
      state.open.delete(key);
      state.closing.delete(key);
    }
    render();
  };
  if (reducedMotion.matches) return finish();
  for (const key of keys) state.closing.add(key);
  render();
  setTimeout(finish, MOTION_MS);
}

// Each card's top, by item index, to glide moved cards from.
function cardTops() {
  return new Map([...main.querySelectorAll(".item")].map((node) => [node.dataset.index, node.getBoundingClientRect().top]));
}

function glideCards(before) {
  for (const node of main.querySelectorAll(".item")) {
    const shift = before.get(node.dataset.index) - node.getBoundingClientRect().top;
    if (shift) node.animate([{ transform: `translateY(${shift}px)` }, { transform: "none" }], { duration: MOTION_MS, easing: "cubic-bezier(.2, .8, .2, 1)" });
  }
}

function clearSelection() {
  state.selected.clear();
  render();
}


function message(title, ...lines) {
  return el("div", { class: "empty card" }, el("h1", { class: "title" }, title), lines);
}

function noTickets() {
  return message("No tickets/ folder here",
    el("p", {}, "Run ", el("code", {}, "npx @subhasishdasfreelance/specflow init"), " in your project first, then start the UI there with ",
      el("code", {}, "npx @subhasishdasfreelance/specflow ui"), "."));
}

function noPlan() {
  const branchPlan = state.list.branch && state.path === `${state.list.branch}.json`;
  if (!branchPlan) return message("Plan not found", el("p", {}, "There is no ", el("code", {}, `tickets/${state.path}`), ". Pick a plan from the list."));
  return message("This branch has no plan yet",
    el("p", {}, "Branch ", el("code", {}, state.list.branch), " will get its plan in ", el("code", {}, `tickets/${state.path}`), "."),
    el("ol", { class: "steps" },
      el("li", {}, "Talk the change through with Claude."),
      el("li", {}, "Run ", el("code", {}, "/plan"), " to write the plan."),
      el("li", {}, "Set the items you approve to ", el("strong", {}, "Todo"), " here, then run ", el("code", {}, "/build"), ".")),
    el("p", { class: "muted" }, "This page updates by itself as soon as the plan appears."));
}

function banners() {
  return [
    state.offline && el("div", { class: "banner" }, "Can't reach the plans server. Is ", el("code", {}, "specflow ui"), " still running?"),
    state.error && el("div", { class: "banner" }, el("code", {}, `tickets/${state.path}`),
      " can't be read as a plan right now. If Claude is not writing it, run ",
      el("code", {}, "python3 .claude/scripts/validate_plan.py"), "."),
  ];
}

function mainView() {
  if (!state.list) return state.offline ? banners() : el("p", { class: "muted" }, "Loading plans…");
  if (!state.list.hasTickets) return noTickets();
  if (!state.path) return message("Pick a plan", el("p", {}, "Choose a plan from the list."));
  if (state.text === null) return noPlan();
  if (!state.plan) return banners();
  return [banners(), renderPlan(state, actions, visibleIndexes())];
}

function render() {
  if (menuIsOpen()) {
    state.renderHeld = true; // a live update must not shut the menu under the mouse
    return;
  }
  state.renderHeld = false;
  const focused = document.activeElement;
  const focusCard = focused?.closest?.(".item")?.dataset.index;
  const focusPart = focused?.dataset?.focus;
  const bulkButton = bulk.contains(focused) ? [...bulk.querySelectorAll("button")].indexOf(focused) : -1;
  const before = state.glide && !reducedMotion.matches ? cardTops() : null;
  sidebar.replaceChildren(...renderSidebar(state.list, state.path, openPlan));
  main.replaceChildren(...[mainView()].flat(Infinity).filter(Boolean));
  renderBulkBar(bulk, selectedEntries(), (to) => changeStatuses(selectedEntries(), to), clearSelection);
  if (before) glideCards(before);
  state.flash.clear();
  state.justOpened.clear();
  state.justTicked.clear();
  state.glide = false;
  if (focusCard !== undefined && focusPart) main.querySelector(`.item[data-index="${focusCard}"] [data-focus="${focusPart}"]`)?.focus();
  else if (focusPart) main.querySelector(`[data-focus="${focusPart}"]`)?.focus();
  if (bulkButton >= 0) refocusBulkBar(bulkButton);
}

// Focus was in the bulk bar, whose buttons were just rebuilt: stay on the same button,
// or leave the bar when it hid (after a move or clear).
function refocusBulkBar(index) {
  const buttons = bulk.querySelectorAll("button");
  if (bulk.hidden || !buttons.length) return leaveBulk();
  buttons[Math.min(index, buttons.length - 1)].focus({ preventScroll: true });
}

window.addEventListener("popstate", () => {
  state.urlPlan = new URLSearchParams(location.search).get("plan");
  refresh();
});
function openLegend() {
  if (legend.open) return;
  renderLegend(legend);
  legend.showModal();
}

// The card that keys act on: the one under the mouse, or else the one holding keyboard focus.
function setCurrent(target) {
  const card = target?.closest?.(".item");
  const index = card ? Number(card.dataset.index) : null;
  if (index === state.current) return;
  state.current = index;
  for (const node of main.querySelectorAll(".item.current")) node.classList.remove("current");
  card?.classList.add("current");
}

function withCurrent(fn) {
  if (state.current !== null && visibleIndexes().includes(state.current)) fn(state.current);
}

// Previous (-1) or next (1) plan, in the sidebar's order.
function stepPlan(step) {
  const paths = [...sidebar.querySelectorAll(".plan-link")].map((link) => new URL(link.href).searchParams.get("plan"));
  const next = paths[paths.indexOf(state.path) + step];
  if (next) openPlan(next);
}

function nextBlocked() {
  const items = state.plan.items;
  if (!items.some((item) => item.status === "blocked")) return toast("No blocked cards.");
  if (state.filter !== "blocked") state.filter = "all";
  const order = visibleIndexes(); // screen order
  const blocked = order.filter((i) => items[i].status === "blocked");
  const index = blocked.find((i) => order.indexOf(i) > order.indexOf(state.current)) ?? blocked[0];
  state.open.add(items[index].text);
  state.current = index;
  render();
  const card = main.querySelector(`.item[data-index="${index}"]`);
  card?.scrollIntoView({ block: "center", behavior: "smooth" });
  card?.querySelector('[data-focus="toggle"]')?.focus({ preventScroll: true });
}

function goToBulkBar() {
  if (!state.selected.size) return toast("Nothing ticked.");
  if (!bulk.contains(document.activeElement)) state.beforeBulk = document.activeElement;
  bulk.querySelector("button")?.focus();
}

// Previous (-1) or next (1) button in the bulk bar, wrapping at both ends.
function stepBulkBar(step) {
  const buttons = [...bulk.querySelectorAll("button")];
  buttons[(buttons.indexOf(document.activeElement) + step + buttons.length) % buttons.length]?.focus();
}

// Back to where focus was before M; if that is gone, the current card, the first card, or select all.
// No scrolling, so a mouse click on Move never jumps back to an old card.
function leaveBulk() {
  const before = state.beforeBulk;
  state.beforeBulk = null;
  const target = [
    before?.isConnected && before !== document.body ? before : null,
    main.querySelector(`.item[data-index="${state.current}"] [data-focus="toggle"]`),
    main.querySelector('.item [data-focus="toggle"]'),
    main.querySelector('[data-focus="select-all"]'),
  ].find(Boolean);
  target?.focus({ preventScroll: true });
}

const keyHandlers = {
  clear: () => state.selected.size && clearSelection(),
  select: () => withCurrent((i) => select(i, false)),
  selectRange: () => withCurrent((i) => select(i, true)),
  selectAll: () => actions.selectAll(),
  toggleOpen: () => withCurrent((i) => actions.toggleOpen(state.plan.items[i].text)),
  toggleAll: () => actions.setAllOpen(!visibleIndexes().every((i) => state.open.has(state.plan.items[i].text))),
  menu: () => withCurrent((i) => main.querySelector(`.item[data-index="${i}"] .select`)?.click()),
  filter: ({ n }) => {
    const counts = summary(state.plan);
    const filters = ["all", ...STATUSES.filter((status) => counts[status.name]).map((status) => status.name)];
    if (filters[n - 1]) actions.setFilter(filters[n - 1]);
  },
  prevPlan: () => stepPlan(-1),
  nextPlan: () => stepPlan(1),
  branchPlan: () => state.list?.branch && openPlan(`${state.list.branch}.json`),
  nextBlocked,
  bulkBar: goToBulkBar,
  bulkStep: ({ step }) => stepBulkBar(step),
  leaveBulk,
  undo,
  legend: openLegend,
};
const PLAN_FREE = ["clear", "legend", "prevPlan", "nextPlan", "branchPlan"];

document.addEventListener("keydown", (event) => {
  const found = keyAction(event, { menuOpen: menuIsOpen(), legendOpen: legend.open, inBulk: bulk.contains(document.activeElement) });
  if (!found || (!state.plan && !PLAN_FREE.includes(found.action))) return;
  event.preventDefault();
  keyHandlers[found.action](found);
});
// The top bar looks like the page until the content scrolls under it, then fades into frosted glass.
const topbar = document.querySelector(".topbar");
function markTopbarAtTop() {
  topbar.classList.toggle("at-top", window.scrollY === 0);
}
window.addEventListener("scroll", markTopbarAtTop, { passive: true });
markTopbarAtTop();
// Leaving the bar by Tab or by clicking a control forgets the place M would return to.
bulk.addEventListener("focusout", (event) => {
  if (event.relatedTarget && !bulk.contains(event.relatedTarget)) state.beforeBulk = null;
});
main.addEventListener("mouseover", (event) => setCurrent(event.target));
main.addEventListener("focusin", (event) => setCurrent(event.target));
main.addEventListener("mouseleave", () => setCurrent(document.activeElement));
document.getElementById("menu").addEventListener("click", () => document.body.classList.toggle("menu-open"));

applyTheme(savedTheme());
renderTopbar(document.getElementById("topbar-tools"), openLegend);
onMenuClose(() => state.renderHeld && render());
state.urlPlan = new URLSearchParams(location.search).get("plan");
poll();
