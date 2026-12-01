// The sidebar: every plan grouped by folder, with its progress and the current branch's badge.
import { el, progressBar } from "./dom.mjs";

// "?plan=feature/login.json", keeping the slashes readable.
export function planHref(planPath) {
  return `?plan=${planPath.split("/").map(encodeURIComponent).join("/")}`;
}

// Plans grouped by folder, folders and plans kept in the order they arrive.
export function groupByFolder(plans) {
  const groups = new Map();
  for (const plan of plans) {
    const folder = plan.path.includes("/") ? plan.path.slice(0, plan.path.lastIndexOf("/") + 1) : "";
    if (!groups.has(folder)) groups.set(folder, []);
    groups.get(folder).push(plan);
  }
  return [...groups];
}

// "4/17": finished items (verified or verified human skipped) out of all. A missing count is 0.
export function progressText(summary) {
  const total = Object.values(summary).reduce((sum, n) => sum + n, 0);
  const finished = (summary.verified ?? 0) + (summary["verified human skipped"] ?? 0);
  return `${finished}/${total}`;
}

function planLink(plan, isOpen, isCurrent, onOpen) {
  const name = plan.path.slice(plan.path.lastIndexOf("/") + 1).replace(/\.json$/, "");
  return el("a", {
    class: `plan-link${isOpen ? " open" : ""}`,
    href: planHref(plan.path),
    "aria-current": isOpen ? "page" : null,
    onclick: (event) => {
      event.preventDefault();
      onOpen(plan.path);
    },
  },
  el("span", { class: "plan-name" }, name, isCurrent && el("span", { class: "badge" }, "current branch")),
  plan.summary
    ? el("span", { class: "plan-meta" }, progressBar(plan.summary), el("span", { class: "count" }, progressText(plan.summary)))
    : el("span", { class: "plan-meta invalid" }, "can't be read"));
}

export function renderSidebar(list, openPath, onOpen) {
  const header = el("div", { class: "brand" },
    el("img", { class: "logo", src: "/logo/specflow-logo-light.svg", alt: "" }), // the transparent logo, on the dark sidebar
    el("span", { class: "title" }, "specflow plans"));
  if (!list?.plans.length) return [header, el("p", { class: "label sidebar-empty" }, "no plans yet")];
  const branchPlan = list.branch && `${list.branch}.json`;
  return [header, ...groupByFolder(list.plans).map(([folder, plans]) =>
    el("section", { class: "group" },
      folder && el("h2", { class: "label" }, folder),
      plans.map((plan) => planLink(plan, plan.path === openPath, plan.path === branchPlan, onOpen))))];
}
