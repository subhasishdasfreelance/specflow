import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { parseInline, parseMarkdown, renderMarkdown, slug } from "./markdown.mjs";

test("inline code, bold and links", () => {
  assert.deepEqual(parseInline("Run `npx specflow` **now**, see [Plans UI](#plans-ui)."), [
    { type: "text", text: "Run " },
    { type: "code", text: "npx specflow" },
    { type: "text", text: " " },
    { type: "bold", parts: [{ type: "text", text: "now" }] },
    { type: "text", text: ", see " },
    { type: "link", href: "#plans-ui", parts: [{ type: "text", text: "Plans UI" }] },
    { type: "text", text: "." },
  ]);
});

test("single stars stay plain text", () => {
  assert.deepEqual(parseInline("*(you)* set it"), [{ type: "text", text: "*(you)* set it" }]);
  assert.deepEqual(parseInline("a * b"), [{ type: "text", text: "a * b" }]);
});

test("a javascript: link stays plain text", () => {
  const parts = parseInline("[click](javascript:alert(1))");
  assert.ok(parts.every((part) => part.type === "text"));
  assert.equal(parts.map((part) => part.text).join(""), "[click](javascript:alert(1))");
});

test("block types", () => {
  const blocks = parseMarkdown([
    "# Title",
    "",
    "One line",
    "and the next.",
    "",
    "- a",
    "- b",
    "1. first",
    "2. second",
    "",
    "| Key | Does |",
    "|---|---|",
    "| `a | b` | pipe in code |",
    "",
    "```",
    "npm run x",
    "```",
  ].join("\n"));
  assert.deepEqual(blocks.map((block) => block.type), ["heading", "paragraph", "list", "list", "table", "code"]);
  assert.equal(blocks[0].id, "title");
  assert.deepEqual(blocks[1].parts, [{ type: "text", text: "One line and the next." }]);
  assert.equal(blocks[2].ordered, false);
  assert.equal(blocks[3].ordered, true);
  assert.equal(blocks[4].rows[0][0][0].text, "a | b");
  assert.equal(blocks[5].text, "npm run x");
});

test("heading anchors match GitHub's", () => {
  assert.equal(slug("Plans UI"), "plans-ui");
  assert.equal(slug("Changing the workflow itself"), "changing-the-workflow-itself");
});

test("the README parses without losing text", () => {
  const readme = fs.readFileSync(new URL("../README.md", import.meta.url), "utf8");
  const blocks = parseMarkdown(readme);
  assert.ok(blocks.some((block) => block.type === "table"));
  assert.ok(blocks.some((block) => block.type === "code"));
});

test("![alt](src) parses as an image", () => {
  assert.deepEqual(parseInline("![specflow logo](planui/logo/a.svg)"), [{ type: "image", alt: "specflow logo", src: "planui/logo/a.svg" }]);
});

// Just enough of document.createElement for renderMarkdown, without a browser.
function fakeDocument() {
  const node = (tagName) => ({
    tagName, attrs: {}, children: [],
    setAttribute(key, value) { this.attrs[key] = value; },
    addEventListener() {},
    append(...children) { this.children.push(...children); },
  });
  globalThis.document = { createElement: node };
}

test("an image renders with the src imageSrc gives, or as its alt text", () => {
  fakeDocument();
  const paragraph = (options) => renderMarkdown("![logo](planui/logo/a.svg)", options).children[0];
  const img = paragraph({ imageSrc: (src) => `/${src}` }).children[0];
  assert.equal(img.tagName, "img");
  assert.deepEqual(img.attrs, { src: "/planui/logo/a.svg", alt: "logo" });
  assert.deepEqual(paragraph({ imageSrc: () => null }).children, ["logo"]);
  assert.deepEqual(paragraph().children, ["logo"]);
  delete globalThis.document;
});
