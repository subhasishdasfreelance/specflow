// Contrast checks for the color roles in design.css, in both themes.
// WCAG 2 ratios (4.5:1 text, 3:1 control edges) plus APCA lightness contrast (Lc), which catches
// dark text on mid-tone fills that WCAG 2 passes but people find hard to read.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

// Git on Windows may check the file out with CRLF line endings.
const css = fs.readFileSync(new URL("./design.css", import.meta.url), "utf8").replace(/\r\n/g, "\n");

// The --name: #hex tokens in the block that starts with `opening`.
function tokens(opening) {
  const start = css.indexOf(opening);
  assert.notEqual(start, -1, opening);
  const block = css.slice(start, css.indexOf("}", start));
  return Object.fromEntries([...block.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})/gi)].map((m) => [m[1], m[2]]));
}

const channels = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

function wcag(a, b) {
  const lum = (hex) => {
    const [r, g, b] = channels(hex).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

// APCA 0.0.98G: the absolute Lc of text on a background (75 suits body text, 60 smaller labels).
function apca(text, background) {
  const y = (hex) => {
    const [r, g, b] = channels(hex);
    const lum = 0.2126729 * r ** 2.4 + 0.7151522 * g ** 2.4 + 0.072175 * b ** 2.4;
    return lum < 0.022 ? lum + (0.022 - lum) ** 1.414 : lum;
  };
  const [t, bg] = [y(text), y(background)];
  const s = bg > t ? (bg ** 0.56 - t ** 0.57) * 1.14 : (bg ** 0.65 - t ** 0.62) * 1.14;
  return Math.abs(s) < 0.1 ? 0 : Math.abs(s) * 100 - 2.7;
}

const light = tokens(":root {\n  color-scheme: light;");
const DARK_BLOCK = ':root[data-theme="dark"], .sidebar {'; // the sidebar is dark in every theme
const themes = { light, dark: { ...light, ...tokens(DARK_BLOCK) } };
const SURFACES = ["shell", "surface", "raised", "sunken"];
const READING_SURFACES = [...SURFACES, "hero", "selection"];

for (const [name, theme] of Object.entries(themes)) {
  test(`${name} theme: white text reads clearly on every status fill`, () => {
    const fills = Object.keys(theme).filter((token) => token.startsWith("s-"));
    assert.equal(fills.length, 7);
    for (const fill of fills) {
      assert.ok(wcag(theme["on-fill"], theme[fill]) >= 4.5, `WCAG on ${fill}`);
      assert.ok(apca(theme["on-fill"], theme[fill]) >= 75, `APCA on ${fill}`);
    }
  });

  test(`${name} theme: text reaches Lc 75 and muted text Lc 60 on every surface`, () => {
    for (const surface of READING_SURFACES) {
      assert.ok(wcag(theme.text, theme[surface]) >= 4.5 && apca(theme.text, theme[surface]) >= 75, `text on ${surface}`);
      assert.ok(wcag(theme.muted, theme[surface]) >= 4.5 && apca(theme.muted, theme[surface]) >= 60, `muted on ${surface}`);
    }
  });

  test(`${name} theme: control edges and the focus ring reach 3:1 on every surface`, () => {
    for (const surface of SURFACES) {
      assert.ok(wcag(theme.edge, theme[surface]) >= 3, `edge on ${surface}`);
      assert.ok(wcag(theme.focus, theme[surface]) >= 3, `focus on ${surface}`);
    }
  });
}

// OKLab distance times 100: under about 10, two colors read as the same in a thin bar.
function oklabDistance(a, b) {
  const lab = (hex) => {
    const [r, g, b] = channels(hex).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [
      0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
      1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
      0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
    ];
  };
  return Math.hypot(...lab(a).map((v, i) => v - lab(b)[i])) * 100;
}

test("every status mark is clearly different from every other, the same in both themes", () => {
  const marks = Object.entries(light).filter(([token]) => token.startsWith("m-"));
  assert.equal(marks.length, 8);
  for (const [i, [a, colorA]] of marks.entries()) {
    for (const [b, colorB] of marks.slice(i + 1)) {
      assert.ok(oklabDistance(colorA, colorB) >= 15, `${a} and ${b} are too close`);
    }
  }
  assert.ok(!Object.keys(tokens(DARK_BLOCK)).some((token) => token.startsWith("m-")));
});

test("frosted glass blurs at least 40px", () => {
  assert.ok(Number(css.match(/--glass-blur: (\d+)px/)[1]) >= 40);
});

const GLASS_BLOCKS = [":root {\n  color-scheme: light;", DARK_BLOCK, ":root:not([data-theme=\"light\"]):not([data-theme=\"dark\"]) {"];
const block = (opening) => css.slice(css.indexOf(opening), css.indexOf("}", css.indexOf(opening)));

test("text on the glass tint reaches 4.5:1 over pure black and pure white, in every theme block", () => {
  for (const opening of GLASS_BLOCKS) {
    const tint = block(opening).match(/--glass-tint: rgb\((\d+) (\d+) (\d+)\);/);
    const opacity = block(opening).match(/--glass-opacity: (\.\d+);/);
    assert.ok(tint && opacity, opening);
    const alpha = Number(opacity[1]);
    const text = tokens(opening).text ?? light.text;
    for (const behind of [0, 255]) {
      const mixed = `#${tint.slice(1, 4).map((n) => Math.round(alpha * n + (1 - alpha) * behind).toString(16).padStart(2, "0")).join("")}`;
      assert.ok(wcag(text, mixed) >= 4.5, `${opening}: text on the glass over ${behind ? "white" : "black"}`);
    }
  }
});

test("every theme block defines the glass edge", () => {
  for (const opening of GLASS_BLOCKS) assert.match(block(opening), /--glass-edge: rgb\(/, opening);
});

test("apca matches known values", () => {
  assert.ok(Math.abs(apca("#000000", "#ffffff") - 106) < 1);
  assert.ok(apca("#000000", "#007aff") < 45); // black on bright blue: why the fills carry white text
});

test("the dark roles follow the system setting too", () => {
  const media = css.slice(css.indexOf("@media (prefers-color-scheme: dark)"));
  for (const [name, value] of Object.entries(tokens(DARK_BLOCK))) {
    assert.match(media, new RegExp(`--${name}: ${value};`), name);
  }
});
