// The bar at the top of the content: the theme switch and the button that opens the legend.
import { el } from "./dom.mjs";

const STORAGE_KEY = "planui-theme";
const THEMES = [
  { value: "system", icon: "◐" },
  { value: "light", icon: "☀" },
  { value: "dark", icon: "☾" },
];

// The theme saved in this browser, or system. Storage can be blocked, so it never throws.
export function savedTheme() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return THEMES.some((theme) => theme.value === saved) ? saved : "system";
  } catch {
    return "system";
  }
}

export function applyTheme(choice) {
  document.documentElement.dataset.theme = choice;
  try {
    localStorage.setItem(STORAGE_KEY, choice);
  } catch {
    // Not saved; the choice still holds until the page reloads.
  }
}

export function renderTopbar(container, onLegend) {
  const current = document.documentElement.dataset.theme;
  const choose = (value) => {
    applyTheme(value);
    for (const button of container.querySelectorAll(".segmented button")) {
      button.setAttribute("aria-pressed", String(button.getAttribute("aria-label") === value));
    }
  };
  container.replaceChildren(
    el("div", { class: "segmented", role: "group", "aria-label": "Theme" },
      THEMES.map((theme) =>
        el("button", {
          type: "button",
          "aria-pressed": String(current === theme.value),
          "aria-label": theme.value,
          title: `${theme.value} theme`,
          onclick: () => choose(theme.value),
        }, el("span", { "aria-hidden": "true" }, theme.icon), el("span", { class: "theme-name" }, theme.value)))),
    el("button", {
      type: "button",
      class: "btn-icon",
      title: "Keys and colors (?)",
      "aria-label": "Show the keys and colors",
      onclick: onLegend,
    }, "?"));
}
