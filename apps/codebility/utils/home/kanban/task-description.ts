interface HtmlTextNode {
  type: "text";
  text: string;
}

interface HtmlElementNode {
  type: "element";
  tag: string;
  attrs: Record<string, string>;
  children: HtmlNode[];
}

type HtmlNode = HtmlTextNode | HtmlElementNode;

const VOID_TAGS = new Set([
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "link",
  "meta",
  "param",
  "source",
  "track",
  "wbr",
]);

const RAW_TEXT_TAGS = new Set(["script", "style"]);

const BLOCK_TAGS = new Set([
  "address",
  "article",
  "aside",
  "blockquote",
  "dd",
  "details",
  "div",
  "dl",
  "dt",
  "fieldset",
  "figcaption",
  "figure",
  "footer",
  "form",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "header",
  "hr",
  "li",
  "main",
  "nav",
  "ol",
  "p",
  "pre",
  "section",
  "summary",
  "table",
  "tbody",
  "td",
  "tfoot",
  "th",
  "thead",
  "tr",
  "ul",
]);

const HEADING_TAGS: Record<string, number> = {
  h1: 1,
  h2: 2,
  h3: 3,
  h4: 4,
  h5: 5,
  h6: 6,
};

const SANITIZED_TAGS = new Set([
  "a",
  "b",
  "blockquote",
  "br",
  "code",
  "del",
  "div",
  "em",
  "figcaption",
  "figure",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "hr",
  "i",
  "img",
  "li",
  "mark",
  "ol",
  "p",
  "pre",
  "s",
  "span",
  "strike",
  "strong",
  "sub",
  "sup",
  "table",
  "tbody",
  "td",
  "tfoot",
  "th",
  "thead",
  "tr",
  "u",
  "ul",
]);

const DROPPED_CONTENT_TAGS = new Set([
  "canvas",
  "embed",
  "head",
  "iframe",
  "math",
  "noscript",
  "object",
  "script",
  "style",
  "svg",
  "template",
  "title",
]);

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: "\u00a0",
  ensp: "\u2002",
  emsp: "\u2003",
  thinsp: "\u2009",
  zwnj: "\u200c",
  zwj: "\u200d",
  shy: "\u00ad",
  copy: "\u00a9",
  reg: "\u00ae",
  trade: "\u2122",
  mdash: "\u2014",
  ndash: "\u2013",
  hellip: "\u2026",
  lsquo: "\u2018",
  rsquo: "\u2019",
  ldquo: "\u201c",
  rdquo: "\u201d",
  laquo: "\u00ab",
  raquo: "\u00bb",
  bull: "\u2022",
  middot: "\u00b7",
  deg: "\u00b0",
  plusmn: "\u00b1",
  times: "\u00d7",
  divide: "\u00f7",
  euro: "\u20ac",
  pound: "\u00a3",
  yen: "\u00a5",
  cent: "\u00a2",
  sect: "\u00a7",
  para: "\u00b6",
  larr: "\u2190",
  rarr: "\u2192",
  uarr: "\u2191",
  darr: "\u2193",
  harr: "\u2194",
  check: "\u2713",
  infin: "\u221e",
  ne: "\u2260",
  le: "\u2264",
  ge: "\u2265",
  frac12: "\u00bd",
  frac14: "\u00bc",
  frac34: "\u00be",
  sup1: "\u00b9",
  sup2: "\u00b2",
  sup3: "\u00b3",
  micro: "\u00b5",
  not: "\u00ac",
  ordf: "\u00aa",
  ordm: "\u00ba",
  acute: "\u00b4",
  cedil: "\u00b8",
  uml: "\u00a8",
  macr: "\u00af",
  alpha: "\u03b1",
  beta: "\u03b2",
  gamma: "\u03b3",
  delta: "\u03b4",
  pi: "\u03c0",
  sigma: "\u03c3",
  omega: "\u03c9",
};

const ATTRIBUTE_PATTERN =
  /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;

const HTML_START_PATTERN =
  /^<(p|h[1-6]|ul|ol|blockquote|pre|img|div|table|hr)(?=[\s/>])/i;

export function isHtmlDescription(value: string | null | undefined): boolean {
  if (typeof value !== "string") return false;

  const trimmed = value.replace(/^\uFEFF/, "").trim();
  const match = HTML_START_PATTERN.exec(trimmed);

  if (!match) return false;

  const tag = (match[1] ?? "").toLowerCase();

  if (tag === "img" || tag === "hr") return true;

  return new RegExp(`</${tag}\\s*>`, "i").test(trimmed);
}

function decodeEntities(value: string): string {
  if (!value.includes("&")) return value;

  return value.replace(
    /&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]+);/gi,
    (entity, body: string) => {
      if (body.startsWith("#")) {
        const hex = body[1] === "x" || body[1] === "X";
        const code = Number.parseInt(body.slice(hex ? 2 : 1), hex ? 16 : 10);

        if (
          !Number.isFinite(code) ||
          code <= 0 ||
          code > 0x10ffff ||
          (code >= 0xd800 && code <= 0xdfff)
        ) {
          return "\ufffd";
        }

        return String.fromCodePoint(code);
      }

      return NAMED_ENTITIES[body.toLowerCase()] ?? entity;
    },
  );
}

function parseAttributes(source: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  let match: RegExpExecArray | null;

  ATTRIBUTE_PATTERN.lastIndex = 0;

  while ((match = ATTRIBUTE_PATTERN.exec(source)) !== null) {
    const name = (match[1] ?? "").toLowerCase();
    if (!name || name === "/") continue;
    if (name in attrs) continue;
    attrs[name] = decodeEntities(match[2] ?? match[3] ?? match[4] ?? "");
  }

  return attrs;
}

function findTagEnd(source: string, start: number): number {
  let quote: string | null = null;

  for (let index = start; index < source.length; index += 1) {
    const char = source[index];

    if (quote) {
      if (char === quote) quote = null;
      continue;
    }

    if (char === '"' || char === "'") {
      quote = char;
      continue;
    }

    if (char === ">") return index;
  }

  return -1;
}

function parseHtml(source: string): HtmlElementNode {
  const root: HtmlElementNode = {
    type: "element",
    tag: "#root",
    attrs: {},
    children: [],
  };
  const stack: HtmlElementNode[] = [root];

  const appendText = (value: string) => {
    if (!value) return;
    const parent = stack[stack.length - 1];
    if (!parent) return;
    parent.children.push({ type: "text", text: decodeEntities(value) });
  };

  let cursor = 0;

  while (cursor < source.length) {
    const open = source.indexOf("<", cursor);

    if (open === -1) {
      appendText(source.slice(cursor));
      break;
    }

    if (open > cursor) appendText(source.slice(cursor, open));

    if (source.startsWith("<!--", open)) {
      const close = source.indexOf("-->", open + 4);
      cursor = close === -1 ? source.length : close + 3;
      continue;
    }

    const next = source[open + 1] ?? "";

    if (next === "!" || next === "?") {
      const close = source.indexOf(">", open + 2);
      cursor = close === -1 ? source.length : close + 1;
      continue;
    }

    if (next === "/") {
      const close = source.indexOf(">", open + 2);

      if (close === -1) {
        appendText(source.slice(open));
        break;
      }

      const tag =
        source
          .slice(open + 2, close)
          .trim()
          .split(/\s+/)[0]
          ?.toLowerCase() ?? "";
      let matchedIndex = -1;

      for (let index = stack.length - 1; index >= 1; index -= 1) {
        if (stack[index]?.tag === tag) {
          matchedIndex = index;
          break;
        }
      }

      if (matchedIndex > 0) stack.length = matchedIndex;
      cursor = close + 1;
      continue;
    }

    if (!/[a-zA-Z]/.test(next)) {
      appendText("<");
      cursor = open + 1;
      continue;
    }

    const close = findTagEnd(source, open + 1);

    if (close === -1) {
      appendText(source.slice(open));
      break;
    }

    const rawTag = source.slice(open + 1, close);
    const nameMatch = /^([a-zA-Z][a-zA-Z0-9:-]*)/.exec(rawTag);

    if (!nameMatch) {
      appendText(source.slice(open, close + 1));
      cursor = close + 1;
      continue;
    }

    const tag = (nameMatch[1] ?? "").toLowerCase();

    if (RAW_TEXT_TAGS.has(tag)) {
      const closing = new RegExp(`</${tag}\\s*>`, "i").exec(
        source.slice(close + 1),
      );
      cursor = closing
        ? close + 1 + closing.index + closing[0].length
        : source.length;
      continue;
    }

    const selfClosing = /\/\s*$/.test(rawTag);
    const attrs = parseAttributes(rawTag.slice(nameMatch[0].length));
    const node: HtmlElementNode = { type: "element", tag, attrs, children: [] };
    let parent = stack[stack.length - 1];

    if (!parent) break;

    if (
      (tag === "p" && parent.tag === "p") ||
      (tag === "li" && parent.tag === "li") ||
      (tag === "tr" && parent.tag === "tr") ||
      ((tag === "td" || tag === "th") &&
        (parent.tag === "td" || parent.tag === "th"))
    ) {
      stack.pop();
      parent = stack[stack.length - 1];
    }

    if (!parent) break;

    if (parent.tag === "p" && BLOCK_TAGS.has(tag)) {
      stack.pop();
      parent = stack[stack.length - 1];
    }

    if (!parent) break;

    parent.children.push(node);

    if (!VOID_TAGS.has(tag) && !selfClosing) stack.push(node);

    cursor = close + 1;
  }

  return root;
}

function stripUrlNoise(value: string): string {
  let result = "";

  for (const char of value) {
    if (/\s/.test(char)) continue;
    const code = char.charCodeAt(0);
    if (code <= 0x20 || code === 0x7f) continue;
    result += char;
  }

  return result;
}

function protocolOf(value: string): string | null {
  const match = /^([a-z][a-z0-9+.-]*):/.exec(stripUrlNoise(value).toLowerCase());
  return match?.[1] ?? null;
}

function safeLinkHref(raw: string): string | null {
  const value = raw.trim();
  if (!value) return null;

  const protocol = protocolOf(value);
  if (protocol === null) return value;

  return protocol === "http" ||
    protocol === "https" ||
    protocol === "mailto" ||
    protocol === "tel"
    ? value
    : null;
}

function safeImageSrc(raw: string): string | null {
  const value = raw.trim();
  if (!value) return null;

  const protocol = protocolOf(value);
  if (protocol === "http" || protocol === "https") return value;

  if (protocol === "data") {
    return /^data:image\/(?:png|jpe?g|gif|webp|avif|bmp)[;,]/.test(
      stripUrlNoise(value).toLowerCase(),
    )
      ? value
      : null;
  }

  return null;
}

function escapeHtmlText(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function escapeHtmlAttribute(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function serializeSanitizedNode(node: HtmlNode): string {
  if (node.type === "text") return escapeHtmlText(node.text);

  const { tag, attrs, children } = node;

  if (DROPPED_CONTENT_TAGS.has(tag)) return "";

  if (!SANITIZED_TAGS.has(tag)) {
    return children.map(serializeSanitizedNode).join("");
  }

  if (tag === "img") {
    const src = safeImageSrc(attrs.src ?? "");
    if (!src) return "";

    const parts = [`src="${escapeHtmlAttribute(src)}"`];
    if (attrs.alt !== undefined) {
      parts.push(`alt="${escapeHtmlAttribute(attrs.alt)}"`);
    }
    if (attrs.title !== undefined) {
      parts.push(`title="${escapeHtmlAttribute(attrs.title)}"`);
    }
    if (attrs.width && /^\d{1,4}%?$/.test(attrs.width)) {
      parts.push(`width="${attrs.width}"`);
    }
    if (attrs.height && /^\d{1,4}%?$/.test(attrs.height)) {
      parts.push(`height="${attrs.height}"`);
    }
    parts.push('loading="lazy"', 'decoding="async"');
    return `<img ${parts.join(" ")} />`;
  }

  let attrText = "";

  if (tag === "a") {
    const href = safeLinkHref(attrs.href ?? "");
    if (!href) return children.map(serializeSanitizedNode).join("");

    const parts = [`href="${escapeHtmlAttribute(href)}"`];
    if (attrs.title !== undefined) {
      parts.push(`title="${escapeHtmlAttribute(attrs.title)}"`);
    }
    if (/^https?:/i.test(href)) {
      parts.push('target="_blank"', 'rel="noopener noreferrer nofollow"');
    }
    attrText = ` ${parts.join(" ")}`;
  } else if (tag === "ol") {
    if (attrs.start && /^\d{1,6}$/.test(attrs.start)) {
      attrText = ` start="${attrs.start}"`;
    }
  } else if (tag === "td" || tag === "th") {
    const parts: string[] = [];
    if (attrs.colspan && /^\d{1,3}$/.test(attrs.colspan)) {
      parts.push(`colspan="${attrs.colspan}"`);
    }
    if (attrs.rowspan && /^\d{1,3}$/.test(attrs.rowspan)) {
      parts.push(`rowspan="${attrs.rowspan}"`);
    }
    if (parts.length > 0) attrText = ` ${parts.join(" ")}`;
  }

  if (tag === "br" || tag === "hr") return `<${tag}${attrText} />`;

  return `<${tag}${attrText}>${children.map(serializeSanitizedNode).join("")}</${tag}>`;
}

export function sanitizeLegacyHtml(html: string): string {
  if (!html) return "";
  return serializeSanitizedNode(parseHtml(html)).trim();
}

function collapseWhitespace(value: string): string {
  return value.replace(/[ \t\r\n\f\v\u00a0]+/g, " ");
}

function escapeMarkdownText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/([`*_~[\]<>])/g, "\\$1")
    .replace(/&(?=#?\w+;)/g, "&amp;");
}

function escapeLineStarts(value: string): string {
  return value
    .split("\n")
    .map((line) =>
      line
        .replace(/^([ \t]*)([#>+-])/, "$1\\$2")
        .replace(/^([ \t]*)(\d+)([.)])(?=[ \t]|$)/, "$1$2\\$3"),
    )
    .join("\n");
}

function wrapInline(open: string, close: string, content: string): string {
  const match = /^([ \t]*)([\s\S]*?)([ \t]*)$/.exec(content);
  if (!match) return content;

  const [, leading = "", core = "", trailing = ""] = match;
  if (!core) return content;

  return `${leading}${open}${core}${close}${trailing}`;
}

function formatMarkdownDestination(url: string): string {
  const cleaned = url.replace(/[\r\n]+/g, "");
  if (!/[\s()<>]/.test(cleaned)) return cleaned;
  return `<${cleaned.replace(/</g, "%3C").replace(/>/g, "%3E")}>`;
}

function escapeTitle(value: string): string {
  return value
    .replace(/\s+/g, " ")
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"');
}

function extractText(node: HtmlNode): string {
  if (node.type === "text") return node.text;
  if (node.tag === "br") return "\n";
  return node.children.map(extractText).join("");
}

function renderCodeSpan(node: HtmlElementNode): string {
  const text = extractText(node).replace(/\r?\n/g, " ");
  if (!text) return "";

  const runs = text.match(/`+/g) ?? [];
  const longest = runs.reduce((max, run) => Math.max(max, run.length), 0);
  const fence = "`".repeat(longest + 1);
  const needsPadding =
    text.startsWith("`") ||
    text.endsWith("`") ||
    (text.startsWith(" ") && text.endsWith(" ") && /[^\s]/.test(text));
  const pad = needsPadding ? " " : "";

  return `${fence}${pad}${text}${pad}${fence}`;
}

function renderImage(node: HtmlElementNode): string {
  const src = safeImageSrc(node.attrs.src ?? "");
  const alt = escapeMarkdownText(collapseWhitespace(node.attrs.alt ?? ""));

  if (!src) return alt;

  const title = node.attrs.title
    ? ` "${escapeTitle(node.attrs.title)}"`
    : "";

  return `![${alt}](${formatMarkdownDestination(src)}${title})`;
}

function renderLink(node: HtmlElementNode, label: string): string {
  const href = safeLinkHref(node.attrs.href ?? "");
  if (!href) return label;

  const trimmedLabel = label.trim();
  const text = trimmedLabel || escapeMarkdownText(href);
  const title = node.attrs.title
    ? ` "${escapeTitle(node.attrs.title)}"`
    : "";

  return `[${text}](${formatMarkdownDestination(href)}${title})`;
}

function renderInline(node: HtmlNode): string {
  if (node.type === "text") {
    return escapeMarkdownText(collapseWhitespace(node.text));
  }

  const children = () => node.children.map(renderInline).join("");

  if (node.tag === "br") return "  \n";
  if (node.tag === "strong" || node.tag === "b") {
    return wrapInline("**", "**", children());
  }
  if (node.tag === "em" || node.tag === "i") {
    return wrapInline("*", "*", children());
  }
  if (node.tag === "s" || node.tag === "strike" || node.tag === "del") {
    return wrapInline("~~", "~~", children());
  }
  if (node.tag === "code") return renderCodeSpan(node);
  if (node.tag === "img") return renderImage(node);
  if (node.tag === "a") return renderLink(node, children());

  if (BLOCK_TAGS.has(node.tag)) {
    return renderBlocks(node.children).join("\n\n");
  }

  return children();
}

function renderPre(node: HtmlElementNode): string {
  const codeChild = node.children.find(
    (child): child is HtmlElementNode =>
      child.type === "element" && child.tag === "code",
  );
  const source = codeChild ?? node;
  const text = extractText(source)
    .replace(/\r\n?/g, "\n")
    .replace(/\n$/, "");
  const className = `${codeChild?.attrs.class ?? ""} ${node.attrs.class ?? ""}`;
  const language =
    /\blanguage-([a-z0-9_+-]+)/i.exec(className)?.[1] ??
    /\blang-([a-z0-9_+-]+)/i.exec(className)?.[1] ??
    "";
  const runs = text.match(/`+/g) ?? [];
  const longest = runs.reduce((max, run) => Math.max(max, run.length), 0);
  const fence = "`".repeat(Math.max(3, longest + 1));

  return `${fence}${language}\n${text}${text ? "\n" : ""}${fence}`;
}

function renderListItem(item: HtmlElementNode, marker: string): string {
  const blocks = renderBlocks(item.children);
  const indent = " ".repeat(marker.length);
  const lines: string[] = [];

  if (blocks.length === 0) return marker.trimEnd();

  blocks.forEach((block, blockIndex) => {
    if (blockIndex > 0) {
      const previous = blocks[blockIndex - 1] ?? "";
      const listPattern = /^(?:[-*+]|\d+\.)\s/;
      const nextIsList = listPattern.test(block);
      const previousIsList = listPattern.test(previous);
      if (!nextIsList || previousIsList) lines.push(indent.trimEnd());
    }
    block.split("\n").forEach((line, lineIndex) => {
      if (blockIndex === 0 && lineIndex === 0) {
        lines.push(`${marker}${line}`);
      } else if (line === "") {
        lines.push(indent.trimEnd());
      } else {
        lines.push(`${indent}${line}`);
      }
    });
  });

  return lines.join("\n");
}

function renderList(node: HtmlElementNode): string {
  const ordered = node.tag === "ol";
  const start = Number.parseInt(node.attrs.start ?? "1", 10);
  let index = Number.isFinite(start) ? start : 1;
  const items: string[] = [];

  for (const child of node.children) {
    if (child.type !== "element" || child.tag !== "li") continue;
    const marker = ordered ? `${index}. ` : "- ";
    index += 1;
    items.push(renderListItem(child, marker));
  }

  if (items.length === 0) return renderBlocks(node.children).join("\n\n");

  return items.join("\n");
}

interface TableRow {
  cells: HtmlElementNode[];
}

function collectTableRows(node: HtmlElementNode): TableRow[] {
  const rows: TableRow[] = [];

  const visit = (current: HtmlElementNode) => {
    for (const child of current.children) {
      if (child.type !== "element") continue;

      if (child.tag === "tr") {
        const cells = child.children.filter(
          (cell): cell is HtmlElementNode =>
            cell.type === "element" && (cell.tag === "td" || cell.tag === "th"),
        );
        rows.push({ cells });
      } else if (child.tag !== "table") {
        visit(child);
      }
    }
  };

  visit(node);
  return rows;
}

function renderTable(node: HtmlElementNode): string[] {
  const rows = collectTableRows(node);
  if (rows.length === 0) return renderBlocks(node.children);

  const columns = Math.max(1, ...rows.map((row) => row.cells.length));
  const formatRow = (cells: HtmlElementNode[]) => {
    const values = Array.from({ length: columns }, (_, index) => {
      const cell = cells[index];
      if (!cell) return "";

      return renderBlocks(cell.children)
        .join(" ")
        .replace(/[ \t]*\n[ \t]*/g, " ")
        .replace(/\|/g, "\\|")
        .trim();
    });

    return `| ${values.join(" | ")} |`;
  };
  const separator = `| ${Array.from({ length: columns }, () => "---").join(" | ")} |`;
  const firstRow = rows[0];
  if (!firstRow) return [];

  return [
    [formatRow(firstRow.cells), separator, ...rows.slice(1).map((row) => formatRow(row.cells))].join(
      "\n",
    ),
  ];
}

function renderInlineContent(children: HtmlNode[]): string {
  return children
    .map(renderInline)
    .join("")
    .replace(/^[ \t\r\n]+|[ \t\r\n]+$/g, "");
}

function renderBlock(node: HtmlElementNode): string[] {
  const tag = node.tag;
  const headingLevel = HEADING_TAGS[tag];

  if (headingLevel) {
    const content = escapeLineStarts(renderInlineContent(node.children));
    return content ? [`${"#".repeat(headingLevel)} ${content}`] : [];
  }

  if (tag === "p") {
    const content = escapeLineStarts(renderInlineContent(node.children));
    return content ? [content] : [];
  }

  if (tag === "ul" || tag === "ol") {
    const list = renderList(node);
    return list ? [list] : [];
  }

  if (tag === "blockquote") {
    const inner = renderBlocks(node.children).join("\n\n");
    if (!inner) return [];
    return [
      inner
        .split("\n")
        .map((line) => (line ? `> ${line}` : ">"))
        .join("\n"),
    ];
  }

  if (tag === "pre") {
    const code = renderPre(node);
    return code ? [code] : [];
  }

  if (tag === "hr") return ["---"];
  if (tag === "table") return renderTable(node);
  if (tag === "tr") {
    const cells = node.children.filter(
      (cell): cell is HtmlElementNode =>
        cell.type === "element" && (cell.tag === "td" || cell.tag === "th"),
    );
    const line = cells
      .map((cell) => renderBlocks(cell.children).join(" ").trim())
      .filter(Boolean)
      .join(" | ");
    return line ? [line] : [];
  }

  return renderBlocks(node.children);
}

function renderBlocks(children: HtmlNode[]): string[] {
  const blocks: string[] = [];
  let inline = "";

  const flush = () => {
    const content = escapeLineStarts(
      inline.replace(/^[ \t\r\n]+|[ \t\r\n]+$/g, ""),
    );
    inline = "";
    if (content) blocks.push(content);
  };

  for (const child of children) {
    if (child.type === "element" && BLOCK_TAGS.has(child.tag)) {
      flush();
      blocks.push(...renderBlock(child));
    } else {
      inline += renderInline(child);
    }
  }

  flush();

  return blocks.filter((block) => block.trim().length > 0);
}

export function legacyHtmlToMarkdown(html: string): string {
  if (!html) return "";

  const source = html.trim();
  if (!source) return "";

  return renderBlocks(parseHtml(source).children).join("\n\n").trim();
}

export function extractDescriptionImageUrls(
  value: string | null | undefined,
): string[] {
  if (!value) return [];

  const urls: string[] = [];
  const seen = new Set<string>();

  const add = (raw: string) => {
    const src = safeImageSrc(raw);
    if (!src || seen.has(src)) return;
    seen.add(src);
    urls.push(src);
  };

  if (isHtmlDescription(value)) {
    const walk = (node: HtmlNode) => {
      if (node.type === "text") return;
      if (node.tag === "img") {
        add(node.attrs.src ?? "");
        return;
      }
      node.children.forEach(walk);
    };

    walk(parseHtml(value));
    return urls;
  }

  const pattern =
    /!\[(?:\\.|[^\]\\])*\]\(\s*(<[^<>\n]*>|[^\s)]+)(?:\s+(?:"[^"]*"|'[^']*'|\([^)]*\)))?\s*\)/g;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(value)) !== null) {
    let destination = match[1] ?? "";
    if (destination.startsWith("<") && destination.endsWith(">")) {
      destination = destination.slice(1, -1);
    }
    add(destination);
  }

  return urls;
}

export function descriptionToDraft(
  value: string | null | undefined,
): string {
  if (!value) return "";
  return isHtmlDescription(value) ? legacyHtmlToMarkdown(value) : value;
}
