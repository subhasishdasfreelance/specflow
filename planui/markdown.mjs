// A small Markdown reader for the README tab: headings, paragraphs, bullet and numbered lists,
// tables and fenced code, with inline code, bold, links and images. Anything else shows as plain text.
// parseMarkdown is pure (tested in node); renderMarkdown builds the DOM with el(), so text never becomes HTML.
import { el } from "./dom.mjs";

const SAFE_LINK = /^(https?:\/\/|#)/i;

// Inline parts: [{ type: "text" | "code" | "bold" | "link" | "image", text, parts, href, alt, src }].
export function parseInline(text) {
  const parts = [];
  const pattern = /`([^`]+)`|\*\*(.+?)\*\*|!\[([^\]]*)\]\(([^)\s]+)\)|\[([^\]]+)\]\(([^)\s]+)\)/g;
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    if (match.index > last) parts.push({ type: "text", text: text.slice(last, match.index) });
    const [whole, code, bold, alt, src, label, href] = match;
    if (code !== undefined) parts.push({ type: "code", text: code });
    else if (bold !== undefined) parts.push({ type: "bold", parts: parseInline(bold) });
    else if (src !== undefined) parts.push({ type: "image", alt, src });
    else if (SAFE_LINK.test(href)) parts.push({ type: "link", href, parts: parseInline(label) });
    else parts.push({ type: "text", text: whole });
    last = match.index + whole.length;
  }
  if (last < text.length) parts.push({ type: "text", text: text.slice(last) });
  return parts;
}

// Split a table row on pipes that are not inside `code`.
function cells(line) {
  const out = [""];
  let inCode = false;
  for (const char of line.trim().replace(/^\||\|$/g, "")) {
    if (char === "`") inCode = !inCode;
    if (char === "|" && !inCode) out.push("");
    else out[out.length - 1] += char;
  }
  return out.map((cell) => parseInline(cell.trim()));
}

const BULLET = /^\s*[-*]\s+/;
const NUMBERED = /^\s*\d+\.\s+/;
const TABLE_RULE = /^\s*\|?\s*:?-{3,}/;

// Blocks: heading { level, parts, id }, paragraph { parts }, list { ordered, items }, table { head, rows }, code { text }.
export function parseMarkdown(text) {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const blocks = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i += 1;
    } else if (line.startsWith("```")) {
      const end = lines.findIndex((next, j) => j > i && next.startsWith("```"));
      const stop = end === -1 ? lines.length : end;
      blocks.push({ type: "code", text: lines.slice(i + 1, stop).join("\n") });
      i = stop + 1;
    } else if (/^#{1,6}\s/.test(line)) {
      const [, hashes, title] = line.match(/^(#{1,6})\s+(.*)$/);
      blocks.push({ type: "heading", level: hashes.length, parts: parseInline(title), id: slug(title) });
      i += 1;
    } else if (line.trim().startsWith("|") && TABLE_RULE.test(lines[i + 1] ?? "")) {
      const head = cells(line);
      const rows = [];
      i += 2;
      while (i < lines.length && lines[i].trim().startsWith("|")) rows.push(cells(lines[i++]));
      blocks.push({ type: "table", head, rows });
    } else if (BULLET.test(line) || NUMBERED.test(line)) {
      const ordered = NUMBERED.test(line);
      const marker = ordered ? NUMBERED : BULLET;
      const items = [];
      while (i < lines.length && marker.test(lines[i])) items.push(parseInline(lines[i++].replace(marker, "")));
      blocks.push({ type: "list", ordered, items });
    } else {
      const paragraph = [];
      while (i < lines.length && lines[i].trim() && !/^(#{1,6}\s|```)/.test(lines[i]) && !BULLET.test(lines[i]) && !NUMBERED.test(lines[i]) && !lines[i].trim().startsWith("|")) {
        paragraph.push(lines[i++].trim());
      }
      blocks.push({ type: "paragraph", parts: parseInline(paragraph.join(" ")) });
    }
  }
  return blocks;
}

// "Plans UI" → "plans-ui", the anchor GitHub gives a heading.
export function slug(title) {
  return title.toLowerCase().replace(/[`*]/g, "").replace(/[^\w\s-]/g, "").trim().replace(/\s+/g, "-");
}

// An image shows only when imageSrc maps its src to a page file; otherwise its alt text shows,
// so the page never loads images from the internet.
function image(part, imageSrc) {
  const src = imageSrc?.(part.src) ?? null;
  return src === null ? part.alt : el("img", { src, alt: part.alt });
}

function inline(parts, container, imageSrc) {
  return parts.map((part) => {
    if (part.type === "text") return part.text;
    if (part.type === "code") return el("code", {}, part.text);
    if (part.type === "image") return image(part, imageSrc);
    if (part.type === "bold") return el("strong", {}, inline(part.parts, container, imageSrc));
    if (part.href.startsWith("#")) {
      return el("a", {
        href: part.href,
        onclick: (event) => {
          event.preventDefault(); // scroll inside the legend, without touching the page's URL
          container.querySelector(`[id="${CSS.escape(part.href.slice(1))}"]`)?.scrollIntoView({ behavior: "smooth" });
        },
      }, inline(part.parts, container, imageSrc));
    }
    return el("a", { href: part.href, target: "_blank", rel: "noopener noreferrer" }, inline(part.parts, container, imageSrc));
  });
}

// imageSrc(src): the page path to load an image from, or null to show its alt text instead.
export function renderMarkdown(text, { imageSrc } = {}) {
  const container = el("div", { class: "md" });
  const parts = (list) => inline(list, container, imageSrc);
  container.append(...parseMarkdown(text).map((block) => {
    if (block.type === "heading") return el(`h${Math.min(block.level + 1, 6)}`, { id: block.id }, parts(block.parts));
    if (block.type === "paragraph") return el("p", {}, parts(block.parts));
    if (block.type === "code") return el("pre", {}, el("code", {}, block.text));
    if (block.type === "list") return el(block.ordered ? "ol" : "ul", {}, block.items.map((item) => el("li", {}, parts(item))));
    return el("div", { class: "md-table" }, el("table", {},
      el("thead", {}, el("tr", {}, block.head.map((cell) => el("th", {}, parts(cell))))),
      el("tbody", {}, block.rows.map((row) => el("tr", {}, row.map((cell) => el("td", {}, parts(cell))))))));
  }));
  return container;
}
