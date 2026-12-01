// The open plan: header card, status filters, and one card per item with its details collapsed.
import { STATUSES, summary } from "./plan.mjs";
import { el, progressBar, statusInfo } from "./dom.mjs";
import { statusSelect } from "./status-menu.mjs";

function plural(n, word) {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

// The plan's title field, or else its file name: "feature/plans-ui.json" gives "plans ui".
export function planTitle(planPath, plan) {
  if (typeof plan?.title === "string" && plan.title.trim()) return plan.title.trim();
  return planPath.slice(planPath.lastIndexOf("/") + 1).replace(/\.json$/, "").replace(/[-_]+/g, " ");
}

function header(state, counts) {
  return el("header", { class: "hero" },
    el("p", { class: "hero-path" }, `tickets/${state.path}`),
    el("h1", { class: "title hero-title" }, planTitle(state.path, state.plan)),
    el("p", { class: "hero-caption" }, state.plan.goal),
    progressBar(counts, "progress hero-progress"));
}

function filterChips(counts, total, filter, setFilter) {
  const chip = (value, label, count, css) =>
    el("button", {
      type: "button",
      class: `chip${filter === value ? " active" : ""}`,
      "aria-pressed": String(filter === value),
      "data-focus": `chip-${value}`,
      onclick: () => setFilter(value),
    }, css && el("span", { class: `dot ${css}` }), label, el("span", { class: "count" }, String(count)));
  return el("div", { class: "chips" },
    chip("all", "all", total),
    STATUSES.filter((status) => counts[status.name]).map((status) =>
      chip(status.name, status.label, counts[status.name], statusInfo(status.name).css)));
}

function note(kind, title, lines) {
  if (!lines?.length) return null;
  return el("div", { class: `note note-${kind}` },
    el("h4", { class: "label" }, title),
    el("ul", {}, lines.map((line) => el("li", {}, line))));
}

function details(item) {
  return el("div", { class: "panel item-details" },
    note("question", "questions", item.questions),
    el("h4", { class: "label" }, "changes"),
    el("ol", { class: "changes" }, (item.changes ?? []).map((change) => el("li", {}, change))),
    el("h4", { class: "label" }, "files"),
    el("div", { class: "files" }, (item.files ?? []).map((file) => el("code", {}, file))),
    note("warning", "warnings", item.warnings),
    note("scope", "out of scope", item.out_of_scope));
}

function card(state, actions, index) {
  const item = state.plan.items[index];
  const key = item.text;
  const open = state.open.has(key);
  const toggle = (event) => {
    if (!event.target.closest("input, .select-wrap")) actions.toggleOpen(key);
  };
  const classes = ["card", "item", statusInfo(item.status).css, open && "open", state.flash.has(key) && "flash", state.current === index && "current", state.selected.has(key) && "selected",
    state.justOpened.has(key) && "opening", state.closing.has(key) && "closing"];
  return el("article", { class: classes.filter(Boolean).join(" "), "data-index": String(index) },
    el("div", { class: "item-head", onclick: toggle },
      el("div", { class: "item-bar" },
        el("input", {
          type: "checkbox",
          "aria-label": "Select item",
          "data-focus": "check",
          class: state.justTicked.has(key) ? "pop" : null,
          checked: state.selected.has(key),
          onclick: (event) => actions.select(index, event.shiftKey),
        }),
        statusSelect(item, (to) => actions.setStatus(index, to)),
        el("span", { class: "label facts" },
          `${plural(item.files?.length ?? 0, "file")} · ${plural(item.changes?.length ?? 0, "change")}`,
          item.questions?.length && el("span", { class: "mark s-blocked", title: "Has questions" }, `? ${item.questions.length}`),
          item.warnings?.length && el("span", { class: "mark s-doing", title: "Has warnings" }, `! ${item.warnings.length}`)),
        el("button", {
          type: "button",
          class: "btn-icon toggle",
          "data-focus": "toggle",
          "aria-expanded": String(open),
          "aria-label": open ? "Hide details" : "Show details",
          title: open ? "Hide details" : "Show details",
        }, el("span", { class: "chevron" }))),
      el("p", { class: "item-text" }, item.text)),
    open && el("div", { class: "reveal" }, el("div", {}, details(item))));
}

// The plan page. `visible` is the list of item indexes that pass the filter.
export function renderPlan(state, actions, visible) {
  const counts = summary(state.plan);
  const selectedVisible = visible.filter((i) => state.selected.has(state.plan.items[i].text)).length;
  const selectAll = el("input", {
    type: "checkbox",
    "data-focus": "select-all",
    checked: visible.length > 0 && selectedVisible === visible.length,
    indeterminate: selectedVisible > 0 && selectedVisible < visible.length,
    onclick: actions.selectAll,
  });
  return el("div", { class: "plan" },
    header(state, counts),
    filterChips(counts, state.plan.items.length, state.filter, actions.setFilter),
    el("div", { class: "toolbar" },
      el("label", { class: "label select-all" }, selectAll, "select all"),
      el("span", { class: "spacer" }),
      el("button", { type: "button", class: "btn-ghost", "data-focus": "expand-all", onclick: () => actions.setAllOpen(true) }, "expand all"),
      el("button", { type: "button", class: "btn-ghost", "data-focus": "collapse-all", onclick: () => actions.setAllOpen(false) }, "collapse all")),
    el("div", { class: "cards" }, visible.map((index) => card(state, actions, index))));
}
