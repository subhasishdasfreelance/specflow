// Status changes: the dropdown on each item, the bulk bar for selected items, and the toast.
import { STATUSES, allowedMoves } from "./plan.mjs";
import { el, statusInfo } from "./dom.mjs";

const TOAST_MS = 3000;
let toastTimer;
let openMenu = null; // the open status menu: { close }
let afterMenuClose = () => {};

export function toast(message) {
  const box = document.getElementById("toast");
  box.textContent = message;
  box.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (box.hidden = true), TOAST_MS);
}

export function menuIsOpen() {
  return openMenu !== null;
}

// Run `fn` each time a status menu closes (the page holds back re-renders while one is open).
export function onMenuClose(fn) {
  afterMenuClose = fn;
}

function statusIcon(name) {
  return el("span", { class: "icon", "aria-hidden": "true" }, statusInfo(name).icon);
}

function statusLabel(name) {
  return [statusIcon(name), el("span", { class: "name" }, statusInfo(name).label)];
}

// The open list of moves under a status button. Arrow keys move, Enter picks, Escape or a click outside closes.
function openMoves(wrap, button, moves, onChange) {
  openMenu?.close();
  const options = moves.map((move) => {
    const target = statusInfo(move.to);
    return el("li", {
      role: "option",
      tabindex: "-1",
      class: `menu-item ${target.css}`,
      onclick: (event) => {
        event.stopPropagation(); // the list is gone by the time the click reaches the card, which would toggle
        pick(move.to);
      },
    }, statusIcon(move.to), move.undo ? `Undo: back to ${target.label}` : target.label);
  });
  const list = el("ul", { class: "menu", role: "listbox", "aria-label": "Move to", onkeydown: onKey },
    el("li", { class: "label menu-label", role: "presentation" }, "move to"), options);
  const outside = (event) => {
    if (wrap.contains(event.target)) return;
    close(false);
    // The click moves focus after this handler; if it lands on nothing, give it back to the button.
    setTimeout(() => document.activeElement === document.body && button.focus());
  };

  function close(refocus = true) {
    list.remove();
    button.setAttribute("aria-expanded", "false");
    document.removeEventListener("pointerdown", outside, true);
    openMenu = null;
    if (refocus) button.focus();
    afterMenuClose();
  }
  function pick(to) {
    close();
    onChange(to);
  }
  function onKey(event) {
    const at = options.indexOf(document.activeElement);
    const go = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: options.length - 1 }[event.key];
    if (go !== undefined) options[(go + options.length) % options.length].focus();
    else if (event.key === "Enter" || event.key === " ") pick(moves[at].to);
    else if (event.key === "Escape") close();
    else if (event.key === "Tab") close(false);
    else return;
    if (event.key !== "Tab") event.preventDefault();
    event.stopPropagation();
  }

  wrap.append(list);
  button.setAttribute("aria-expanded", "true");
  document.addEventListener("pointerdown", outside, true);
  openMenu = { close };
  options[0].focus();
}

// The item's status as a colored button that opens the moves the user may make; a plain pill when there are none.
export function statusSelect(item, onChange) {
  const moves = allowedMoves(item);
  const info = statusInfo(item.status);
  if (!moves.length) {
    const hint = item.status === "doing" ? "Claude is working on it" : null;
    return el("span", { class: `pill ${info.css}`, title: hint }, statusLabel(item.status));
  }
  const button = el("button", {
    type: "button",
    class: `select ${info.css}`,
    "aria-haspopup": "listbox",
    "aria-expanded": "false",
    "aria-label": `Status: ${info.label}. Change status`,
    "data-focus": "status",
    onclick: () => (openMenu ? openMenu.close() : openMoves(wrap, button, moves, onChange)),
  }, statusLabel(item.status), el("span", { class: "chevron", "aria-hidden": "true" }));
  const wrap = el("span", { class: "select-wrap" }, button);
  return wrap;
}

// Post the changes ({index, text, from, to}). Returns the new plan text, or null on a refusal or when the server can't be reached.
export async function postChanges(planPath, changes) {
  let res;
  let body;
  try {
    res = await fetch("/api/status", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path: planPath, changes }),
    });
    body = await res.json();
  } catch {
    toast("Can't reach the plans server.");
    return null;
  }
  if (res.ok) return body.text;
  toast(res.status === 409 ? "The plan changed meanwhile. Reloaded, try again." : body.error);
  return null;
}

// Move each entry ({index, item}) that allows it to the status `to`.
// Returns { text, changes } with the new plan text and the changes made, or null.
export async function setStatuses(planPath, entries, to) {
  const movable = entries.filter(({ item }) => allowedMoves(item).some((move) => move.to === to));
  const left = entries.length - movable.length;
  if (!movable.length) {
    toast(`None of the selected items can move to ${statusInfo(to).label}.`);
    return null;
  }
  const changes = movable.map(({ index, item }) => ({ index, text: item.text, from: item.status, to }));
  const text = await postChanges(planPath, changes);
  if (text === null) return null;
  const moved = `${movable.length} moved to ${statusInfo(to).label}`;
  toast(`${left ? `${moved}, ${left} left (not allowed)` : moved} · Ctrl+Z to undo`);
  return { text, changes };
}

// The bar at the bottom while items are selected: count, one "Move N → status" button per possible status, and Clear.
export function renderBulkBar(container, entries, onSet, onClear) {
  container.hidden = !entries.length;
  if (!entries.length) return container.replaceChildren();
  const applies = (status) => entries.filter(({ item }) => allowedMoves(item).some((move) => move.to === status)).length;
  const buttons = STATUSES.filter((status) => applies(status.name)).map((status) => {
    const count = applies(status.name);
    return el("button", {
      type: "button",
      class: `btn ${statusInfo(status.name).css}`,
      title: `Move ${count} of the selected items to ${status.label}`,
      onclick: () => onSet(status.name),
    }, `Move ${count}`, el("span", { class: "arrow", "aria-hidden": "true" }, "→"), statusLabel(status.name));
  });
  container.replaceChildren(
    el("span", { class: "bulk-count" }, `${entries.length} selected`),
    ...(buttons.length ? buttons : [el("span", { class: "label" }, "no status change allowed")]),
    el("button", { type: "button", class: "btn-ghost", onclick: onClear }, "clear"),
  );
}
