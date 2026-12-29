import { describe, expect, it } from "vitest";

import {
  decodeHtmlEntities,
  extractDescriptionImageUrls,
  imageRowMatchesUrls,
  sanitizeAttachmentFileName,
  storagePathFromPublicUrl,
  validateTaskAttachmentFile,
  validateTaskImageFile,
} from "@/lib/global/kanban-task-assets";

const bucketBase =
  "https://abc.supabase.co/storage/v1/object/public/codebility";

function taskImage(name: string): string {
  return bucketBase + "/task-images/user-1/" + name;
}

describe("extractDescriptionImageUrls", () => {
  it("parses markdown image URLs including titles and angle brackets", () => {
    const description = [
      "![shot](" + taskImage("a.png") + ")",
      '![titled](' + taskImage("b.png") + ' "A title")',
      "![angle](<" + taskImage("c.png") + ">)",
    ].join("\n");

    expect(extractDescriptionImageUrls(description)).toEqual([
      taskImage("a.png"),
      taskImage("b.png"),
      taskImage("c.png"),
    ]);
  });

  it("parses legacy HTML img src attributes and decodes entities", () => {
    const description = [
      '<p><img src="' + taskImage("a.png") + '?width=640&amp;quality=80" alt="x"></p>',
      "<img class='preview' src='" + taskImage("b.png") + "'>",
      "<img src=" + taskImage("c.png") + ">",
      '<img data-src="https://evil.example/tracker.png" src="' + taskImage("d.png") + '">',
    ].join("\n");

    expect(extractDescriptionImageUrls(description)).toEqual([
      taskImage("a.png") + "?width=640&quality=80",
      taskImage("b.png"),
      taskImage("c.png"),
      taskImage("d.png"),
    ]);
  });

  it("keeps external image URLs while ignoring data URIs and relative paths", () => {
    const description = [
      "![external](https://images.example.com/picture.png)",
      "![inline](data:image/png;base64,AAAA)",
      "![relative](/uploads/local.png)",
      "![script](javascript:alert(1))",
    ].join("\n");

    expect(extractDescriptionImageUrls(description)).toEqual([
      "https://images.example.com/picture.png",
    ]);
  });

  it("deduplicates repeated references and handles empty input", () => {
    const url = taskImage("a.png");

    expect(
      extractDescriptionImageUrls("![a](" + url + ')\n<img src="' + url + '">'),
    ).toEqual([url]);
    expect(extractDescriptionImageUrls(null)).toEqual([]);
    expect(extractDescriptionImageUrls(undefined)).toEqual([]);
    expect(extractDescriptionImageUrls("")).toEqual([]);
  });
});

describe("storagePathFromPublicUrl", () => {
  it("extracts the bucket path from public and query-string URLs", () => {
    expect(storagePathFromPublicUrl(taskImage("a.png"))).toBe(
      "task-images/user-1/a.png",
    );
    expect(
      storagePathFromPublicUrl(taskImage("a.png") + "?width=640"),
    ).toBe("task-images/user-1/a.png");
  });

  it("returns null for external or malformed URLs", () => {
    expect(
      storagePathFromPublicUrl("https://images.example.com/a.png"),
    ).toBeNull();
    expect(storagePathFromPublicUrl("not a url")).toBeNull();
  });
});

describe("imageRowMatchesUrls", () => {
  const row = {
    public_url: taskImage("a.png"),
    storage_path: "task-images/user-1/a.png",
  };

  it("matches exact, query-string, and entity-decoded references", () => {
    expect(imageRowMatchesUrls(row, [row.public_url])).toBe(true);
    expect(
      imageRowMatchesUrls(row, [row.public_url + "?width=640&quality=80"]),
    ).toBe(true);
    expect(
      imageRowMatchesUrls(row, [row.public_url + "?width=640&amp;quality=80"]),
    ).toBe(true);
  });

  it("does not match external URLs, other uploaded images, or data URIs", () => {
    expect(
      imageRowMatchesUrls(row, ["https://images.example.com/a.png"]),
    ).toBe(false);
    expect(imageRowMatchesUrls(row, [taskImage("b.png")])).toBe(false);
    expect(imageRowMatchesUrls(row, ["data:image/png;base64,AAAA"])).toBe(
      false,
    );
    expect(imageRowMatchesUrls(row, [])).toBe(false);
  });
});

describe("validateTaskImageFile", () => {
  it("accepts allowed image types with mapped extensions", () => {
    expect(validateTaskImageFile({ size: 1024, type: "image/png" })).toEqual({
      ok: true,
      mimeType: "image/png",
      extension: "png",
    });
    expect(validateTaskImageFile({ size: 1024, type: "image/jpeg" })).toEqual({
      ok: true,
      mimeType: "image/jpeg",
      extension: "jpg",
    });
    expect(validateTaskImageFile({ size: 1024, type: "image/webp" })).toEqual({
      ok: true,
      mimeType: "image/webp",
      extension: "webp",
    });
    expect(validateTaskImageFile({ size: 1024, type: "image/gif" })).toEqual({
      ok: true,
      mimeType: "image/gif",
      extension: "gif",
    });
  });

  it("rejects SVG, oversized, empty, and missing files", () => {
    expect(
      validateTaskImageFile({ size: 100, type: "image/svg+xml" }).ok,
    ).toBe(false);
    expect(
      validateTaskImageFile({ size: 6 * 1024 * 1024, type: "image/png" }).ok,
    ).toBe(false);
    expect(validateTaskImageFile({ size: 0, type: "image/png" }).ok).toBe(
      false,
    );
    expect(validateTaskImageFile(null).ok).toBe(false);
  });
});

describe("validateTaskAttachmentFile", () => {
  it("accepts common safe attachments and derives MIME from extension", () => {
    expect(
      validateTaskAttachmentFile({
        name: "spec.pdf",
        size: 2048,
        type: "application/pdf",
      }),
    ).toEqual({
      ok: true,
      fileName: "spec.pdf",
      mimeType: "application/pdf",
    });
    expect(
      validateTaskAttachmentFile({
        name: "notes.md",
        size: 2048,
        type: "",
      }),
    ).toEqual({
      ok: true,
      fileName: "notes.md",
      mimeType: "text/markdown",
    });
    expect(
      validateTaskAttachmentFile({
        name: "report.docx",
        size: 2048,
        type: "application/octet-stream",
      }).ok,
    ).toBe(true);
  });

  it("sanitizes path traversal and rejects dangerous or oversized files", () => {
    const valid = validateTaskAttachmentFile({
      name: "../../My File (final).pdf",
      size: 2048,
      type: "application/pdf",
    });

    expect(valid.ok).toBe(true);
    if (valid.ok) {
      expect(valid.fileName).not.toContain("/");
      expect(valid.fileName).not.toContain("..");
      expect(valid.fileName.endsWith(".pdf")).toBe(true);
    }

    expect(
      validateTaskAttachmentFile({
        name: "payload.exe",
        size: 10,
        type: "application/octet-stream",
      }).ok,
    ).toBe(false);
    expect(
      validateTaskAttachmentFile({
        name: "vector.svg",
        size: 10,
        type: "image/svg+xml",
      }).ok,
    ).toBe(false);
    expect(
      validateTaskAttachmentFile({
        name: "page.html",
        size: 10,
        type: "text/html",
      }).ok,
    ).toBe(false);
    expect(
      validateTaskAttachmentFile({
        name: "big.zip",
        size: 16 * 1024 * 1024,
        type: "application/zip",
      }).ok,
    ).toBe(false);
    expect(
      validateTaskAttachmentFile({
        name: "empty.txt",
        size: 0,
        type: "text/plain",
      }).ok,
    ).toBe(false);
  });
});

describe("sanitizeAttachmentFileName", () => {
  it("keeps safe names, strips directories, and truncates long names", () => {
    expect(sanitizeAttachmentFileName("report-final_v2.pdf")).toBe(
      "report-final_v2.pdf",
    );

    const backslash = String.fromCharCode(92);
    const windowsPath =
      "C:" + backslash + "fakepath" + backslash + "notes.txt";

    expect(sanitizeAttachmentFileName(windowsPath)).toBe("notes.txt");
    expect(sanitizeAttachmentFileName("...")).toBe("attachment");

    const safe = sanitizeAttachmentFileName("a".repeat(200) + ".pdf");

    expect(safe.length).toBeLessThanOrEqual(120);
    expect(safe.endsWith(".pdf")).toBe(true);
  });
});

describe("decodeHtmlEntities", () => {
  it("decodes named and numeric entities", () => {
    expect(decodeHtmlEntities("a&amp;b&#39;c&#x2F;d&quot;e")).toBe(
      "a&b" + String.fromCharCode(39) + "c/d" + String.fromCharCode(34) + "e",
    );
    expect(decodeHtmlEntities("&unknown; &amp;")).toBe("&unknown; &");
  });
});
