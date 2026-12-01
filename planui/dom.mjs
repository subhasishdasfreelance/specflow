// Small page helpers shared by the sidebar, the plan view and the status menu.
import { STATUSES } from "./plan.mjs";

// Build an element: el("a", { class: "link", href, onclick }, "text", child, [more children]).
// Text children become text nodes, so plan text can never inject markup.
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value == null || value === false) continue;
    if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else if (key in node) node[key] = value;
    else node.setAttribute(key, value);
  }
  node.append(...children.flat(Infinity).filter((child) => child != null && child !== false));
  return node;
}

// Label, icon and CSS class of a status: every space becomes a dash ("verified human skipped" → "s-verified-human-skipped").
export function statusInfo(name) {
  const known = STATUSES.find((status) => status.name === name);
  const css = `s-${name.replaceAll(" ", "-")}`;
  return { label: known?.label ?? name, icon: known?.icon ?? "?", css };
}

// A thin bar with one colored part per status.
export function progressBar(counts, className = "progress") {
  const parts = STATUSES.filter((status) => counts[status.name]).map((status) =>
    el("span", {
      class: `segment ${statusInfo(status.name).css}`,
      style: `flex-grow: ${counts[status.name]}`,
      title: `${status.label}: ${counts[status.name]}`,
    }));
  return el("div", { class: className }, parts);
}
