import { describe, expect, it } from "vitest";

import {
  descriptionToDraft,
  extractDescriptionImageUrls,
  isHtmlDescription,
  legacyHtmlToMarkdown,
  sanitizeLegacyHtml,
} from "@/utils/home/kanban/task-description";

describe("isHtmlDescription", () => {
  it("rejects empty, plain text, and markdown values", () => {
    expect(isHtmlDescription(null)).toBe(false);
    expect(isHtmlDescription(undefined)).toBe(false);
    expect(isHtmlDescription("")).toBe(false);
    expect(isHtmlDescription("   ")).toBe(false);
    expect(isHtmlDescription("Plain text with <p> inside")).toBe(false);
    expect(isHtmlDescription("# Heading")).toBe(false);
    expect(isHtmlDescription("![image](https://example.com/a.png)")).toBe(false);
    expect(isHtmlDescription("Use `<p>` for paragraphs")).toBe(false);
    expect(isHtmlDescription("<p>unclosed paragraph")).toBe(false);
  });

  it("accepts legacy Tiptap block HTML", () => {
    expect(isHtmlDescription("<p>Hello</p>")).toBe(true);
    expect(isHtmlDescription("  <h2>Title</h2>  ")).toBe(true);
    expect(isHtmlDescription("<UL><LI>One</LI></UL>")).toBe(true);
    expect(isHtmlDescription('<p class="lead">Hello</p>')).toBe(true);
    expect(isHtmlDescription('<img src="https://example.com/a.png" alt="a" />')).toBe(true);
    expect(isHtmlDescription("<hr>")).toBe(true);
    expect(isHtmlDescription("<blockquote><p>Quote</p></blockquote>")).toBe(true);
    expect(isHtmlDescription("<pre><code>const a = 1;</code></pre>")).toBe(true);
    expect(isHtmlDescription("<table><tr><td>Cell</td></tr></table>")).toBe(true);
    expect(isHtmlDescription("<div><span>Wrapped</span></div>")).toBe(true);
    expect(isHtmlDescription("\uFEFF<p>Bom</p>")).toBe(true);
  });
});

describe("legacyHtmlToMarkdown", () => {
  it("returns an empty string for empty input", () => {
    expect(legacyHtmlToMarkdown("")).toBe("");
    expect(legacyHtmlToMarkdown("   ")).toBe("");
  });

  it("converts paragraphs and inline marks", () => {
    expect(
      legacyHtmlToMarkdown(
        "<p>Hello <strong>bold</strong> and <em>italic</em> and <s>gone</s>.</p>",
      ),
    ).toBe("Hello **bold** and *italic* and ~~gone~~.");
    expect(
      legacyHtmlToMarkdown("<p><b>b</b> <i>i</i> <strike>s</strike> <del>d</del></p>"),
    ).toBe("**b** *i* ~~s~~ ~~d~~");
    expect(
      legacyHtmlToMarkdown("<p><strong><em>both</em></strong></p>"),
    ).toBe("***both***");
  });

  it("converts headings and separates blocks", () => {
    expect(
      legacyHtmlToMarkdown("<h1>One</h1><h2>Two</h2><h3>Three</h3><h4>Four</h4>"),
    ).toBe("# One\n\n## Two\n\n### Three\n\n#### Four");
    expect(
      legacyHtmlToMarkdown("<p>First</p><p>Second</p>"),
    ).toBe("First\n\nSecond");
  });

  it("decodes and escapes entities", () => {
    expect(
      legacyHtmlToMarkdown(
        "<p>Tom &amp; Jerry &lt;3 &quot;hi&quot; &#39;x&#39; &nbsp;end&mdash;now</p>",
      ),
    ).toBe('Tom & Jerry \\<3 "hi" \'x\' end—now');
    expect(legacyHtmlToMarkdown("<p>A &amp; B &copy; 2026</p>")).toBe(
      "A & B © 2026",
    );
    expect(legacyHtmlToMarkdown("<p>Hello&nbsp;<strong>world</strong></p>")).toBe(
      "Hello **world**",
    );
  });

  it("converts bullet and ordered lists, including nesting and start values", () => {
    expect(
      legacyHtmlToMarkdown(
        "<ul><li><p>One</p></li><li><p>Two</p></li></ul>",
      ),
    ).toBe("- One\n- Two");
    expect(
      legacyHtmlToMarkdown(
        "<ol><li><p>First</p></li><li><p>Second</p></li></ol>",
      ),
    ).toBe("1. First\n2. Second");
    expect(
      legacyHtmlToMarkdown(
        "<ul><li><p>Parent</p><ul><li><p>Child</p></li></ul></li><li><p>Sibling</p></li></ul>",
      ),
    ).toBe("- Parent\n  - Child\n- Sibling");
    expect(
      legacyHtmlToMarkdown(
        "<ul><li><p>Parent</p><ol><li><p>One</p></li><li><p>Two</p></li></ol></li></ul>",
      ),
    ).toBe("- Parent\n  1. One\n  2. Two");
    expect(
      legacyHtmlToMarkdown(
        '<ol start="3"><li><p>Three</p></li><li><p>Four</p></li></ol>',
      ),
    ).toBe("3. Three\n4. Four");
    expect(legacyHtmlToMarkdown("<ul><li>One</li><li>Two</li></ul>")).toBe(
      "- One\n- Two",
    );
    expect(
      legacyHtmlToMarkdown("<ul><li><p>One</p><p>Two</p></li></ul>"),
    ).toBe("- One\n\n  Two");
  });

  it("converts links and rejects unsafe href values", () => {
    expect(
      legacyHtmlToMarkdown(
        '<p>See <a href="https://example.com/docs" title="Docs">the docs</a>.</p>',
      ),
    ).toBe('See [the docs](https://example.com/docs "Docs").');
    expect(
      legacyHtmlToMarkdown('<p><a href="https://example.com">https://example.com</a></p>'),
    ).toBe("[https://example.com](https://example.com)");
    expect(
      legacyHtmlToMarkdown('<p><a href="javascript:alert(1)">click</a></p>'),
    ).toBe("click");
    expect(
      legacyHtmlToMarkdown(
        '<p><a href="https://en.wikipedia.org/wiki/Foo_(bar)">link</a></p>',
      ),
    ).toBe("[link](<https://en.wikipedia.org/wiki/Foo_(bar)>)");
  });

  it("converts images, including data URLs, and drops unsafe sources", () => {
    expect(
      legacyHtmlToMarkdown(
        '<p>Before <img src="https://example.com/a.png" alt="diagram"> after</p>',
      ),
    ).toBe("Before ![diagram](https://example.com/a.png) after");
    expect(
      legacyHtmlToMarkdown('<img src="data:image/png;base64,AAAA" alt="pixel">'),
    ).toBe("![pixel](data:image/png;base64,AAAA)");
    expect(
      legacyHtmlToMarkdown('<img src="javascript:alert(1)" alt="bad">'),
    ).toBe("bad");
    expect(
      legacyHtmlToMarkdown(
        '<img src="data:image/svg+xml,%3Csvg%3E" alt="vector">',
      ),
    ).toBe("vector");
  });

  it("converts blockquotes", () => {
    expect(
      legacyHtmlToMarkdown("<blockquote><p>Hello</p><p>World</p></blockquote>"),
    ).toBe("> Hello\n>\n> World");
    expect(
      legacyHtmlToMarkdown("<blockquote><p>One <strong>two</strong></p></blockquote>"),
    ).toBe("> One **two**");
  });

  it("converts inline code, fenced code blocks, and line breaks", () => {
    expect(
      legacyHtmlToMarkdown("<p>Use <code>npm install</code> now.</p>"),
    ).toBe("Use `npm install` now.");
    expect(
      legacyHtmlToMarkdown("<p><code>a `b` c</code></p>"),
    ).toContain("``a `b` c``");
    expect(
      legacyHtmlToMarkdown(
        '<pre><code class="language-ts">const a = 1;\nconsole.log(a);</code></pre>',
      ),
    ).toBe("```ts\nconst a = 1;\nconsole.log(a);\n```");
    expect(
      legacyHtmlToMarkdown("<pre><code>plain\nline</code></pre>"),
    ).toBe("```\nplain\nline\n```");
    expect(legacyHtmlToMarkdown("<p>Line one<br>Line two</p>")).toBe(
      "Line one  \nLine two",
    );
  });

  it("preserves content from unknown tags and drops scripts and styles", () => {
    expect(
      legacyHtmlToMarkdown("<custom-tag>Hello <strong>there</strong></custom-tag>"),
    ).toBe("Hello **there**");
    expect(
      legacyHtmlToMarkdown("<section><p>Inside</p></section>"),
    ).toBe("Inside");
    expect(legacyHtmlToMarkdown("<p>Keep <mark>this</mark></p>")).toBe(
      "Keep this",
    );
    expect(
      legacyHtmlToMarkdown(
        "<p>Safe</p><script>alert(1)</script><style>p{color:red}</style><p>Still</p>",
      ),
    ).toBe("Safe\n\nStill");
  });

  it("escapes literal markdown syntax from text and line starts", () => {
    expect(
      legacyHtmlToMarkdown(
        "<p>Use *stars* and _underscores_ and [brackets] and `ticks`</p>",
      ),
    ).toBe("Use \\*stars\\* and \\_underscores\\_ and \\[brackets\\] and \\`ticks\\`");
    expect(legacyHtmlToMarkdown("<p># not heading</p>")).toBe("\\# not heading");
    expect(legacyHtmlToMarkdown("<p>- not list</p>")).toBe("\\- not list");
    expect(legacyHtmlToMarkdown("<p>1. not ordered</p>")).toBe(
      "1\\. not ordered",
    );
    expect(legacyHtmlToMarkdown("<p>&lt;script&gt;alert(1)&lt;/script&gt;</p>")).toBe(
      "\\<script\\>alert(1)\\</script\\>",
    );
  });

  it("converts tables to markdown tables", () => {
    expect(
      legacyHtmlToMarkdown(
        "<table><thead><tr><th>Name</th><th>Age</th></tr></thead><tbody><tr><td>A</td><td>1</td></tr></tbody></table>",
      ),
    ).toBe("| Name | Age |\n| --- | --- |\n| A | 1 |");
  });

  it("converts a mixed Tiptap document", () => {
    const html = [
      "<h2>Plan</h2>",
      "<p>Ship <strong>fast</strong> &amp; safely.</p>",
      "<ol><li><p>Write tests</p></li><li><p>Open PR</p></li></ol>",
      '<blockquote><p>Stay calm</p></blockquote>',
      '<p><img src="https://example.com/plan.png" alt="plan"></p>',
    ].join("");

    expect(legacyHtmlToMarkdown(html)).toBe([
      "## Plan",
      "Ship **fast** & safely.",
      "1. Write tests\n2. Open PR",
      "> Stay calm",
      "![plan](https://example.com/plan.png)",
    ].join("\n\n"));
  });
});

describe("sanitizeLegacyHtml", () => {
  it("keeps whitelisted tags and strips event handlers, styles, and unknown wrappers", () => {
    expect(
      sanitizeLegacyHtml(
        '<p onclick="alert(1)" style="color:red" class="x">Hi <strong>there</strong></p>',
      ),
    ).toBe("<p>Hi <strong>there</strong></p>");
    expect(sanitizeLegacyHtml("<custom><p>Keep</p></custom>")).toBe("<p>Keep</p>");
    expect(sanitizeLegacyHtml("<p>Text &amp; more &lt; 3</p>")).toBe(
      "<p>Text &amp; more &lt; 3</p>",
    );
  });

  it("removes scripts, styles, frames, and svg content", () => {
    expect(
      sanitizeLegacyHtml(
        "<p>a</p><script>alert(1)</script><style>p{color:red}</style><iframe src=\"x\"></iframe><svg><script>x</script></svg><p>b</p>",
      ),
    ).toBe("<p>a</p><p>b</p>");
  });

  it("allows only safe link and image URLs", () => {
    expect(
      sanitizeLegacyHtml('<a href="https://example.com" onclick="x">Link</a>'),
    ).toBe(
      '<a href="https://example.com" target="_blank" rel="noopener noreferrer nofollow">Link</a>',
    );
    expect(sanitizeLegacyHtml('<a href="javascript:alert(1)">x</a>')).toBe("x");
    expect(sanitizeLegacyHtml('<a href="  java\nscript:alert(1)">x</a>')).toBe("x");
    expect(
      sanitizeLegacyHtml('<a href="https://example.com/?q=1&amp;b=2">x</a>'),
    ).toBe(
      '<a href="https://example.com/?q=1&amp;b=2" target="_blank" rel="noopener noreferrer nofollow">x</a>',
    );
    expect(sanitizeLegacyHtml('<a href="mailto:hi@example.com">mail</a>')).toBe(
      '<a href="mailto:hi@example.com">mail</a>',
    );
    expect(
      sanitizeLegacyHtml(
        '<img src="data:image/png;base64,AAAA" alt="pixel" onerror="alert(1)">',
      ),
    ).toBe(
      '<img src="data:image/png;base64,AAAA" alt="pixel" loading="lazy" decoding="async" />',
    );
    expect(
      sanitizeLegacyHtml(
        '<img src="https://example.com/a.png" alt="a" width="320" height="200">',
      ),
    ).toBe(
      '<img src="https://example.com/a.png" alt="a" width="320" height="200" loading="lazy" decoding="async" />',
    );
    expect(
      sanitizeLegacyHtml('<img src="javascript:alert(1)" onerror="alert(1)" alt="x">'),
    ).toBe("");
    expect(
      sanitizeLegacyHtml('<img src="data:image/svg+xml,%3Csvg%3E" alt="vector">'),
    ).toBe("");
    expect(
      sanitizeLegacyHtml('<img src="data:text/html,&lt;script&gt;alert(1)&lt;/script&gt;">'),
    ).toBe("");
    expect(
      sanitizeLegacyHtml('<img src="x" onerror="alert(1)" alt="relative">'),
    ).toBe("");
    expect(
      sanitizeLegacyHtml('<img src="//example.com/a.png" alt="protocol relative">'),
    ).toBe("");
  });
});

describe("extractDescriptionImageUrls", () => {
  it("extracts markdown image URLs", () => {
    expect(
      extractDescriptionImageUrls(
        '![a](https://example.com/a.png) and ![b](data:image/png;base64,AAAA "t")',
      ),
    ).toEqual(["https://example.com/a.png", "data:image/png;base64,AAAA"]);
    expect(
      extractDescriptionImageUrls(
        "![x](javascript:alert(1)) ![y](https://example.com/a.png) ![z](https://example.com/a.png)",
      ),
    ).toEqual(["https://example.com/a.png"]);
    expect(extractDescriptionImageUrls("")).toEqual([]);
    expect(extractDescriptionImageUrls(null)).toEqual([]);
  });

  it("extracts legacy HTML image URLs", () => {
    expect(
      extractDescriptionImageUrls(
        '<p><img src="https://example.com/a.png"><img src="data:image/png;base64,AAAA"><img src="data:image/svg+xml,x"></p>',
      ),
    ).toEqual(["https://example.com/a.png", "data:image/png;base64,AAAA"]);
  });
});

describe("descriptionToDraft", () => {
  it("converts legacy HTML once and leaves markdown or empty values unchanged", () => {
    expect(descriptionToDraft("<p>Hello <strong>world</strong></p>")).toBe(
      "Hello **world**",
    );
    expect(descriptionToDraft("## Already markdown")).toBe("## Already markdown");
    expect(descriptionToDraft(null)).toBe("");
    expect(descriptionToDraft(undefined)).toBe("");
  });
});
