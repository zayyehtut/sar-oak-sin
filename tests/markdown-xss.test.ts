import { describe, expect, it } from "vitest";
import { renderSafeMarkdown } from "@/lib/markdown";

describe("Zero-XSS AST Markdown renderer", () => {
  it("neutralizes Stored XSS image attribute breakouts and external trackers", async () => {
    const payload =
      "![x src='/assets/a/ch_01_img_01.webp' onerror=alert(1)](https://evil.example/x.png)\n\n" +
      '<img alt=">" src="https://evil.example/tracker.png" onerror="alert(2)">\n\n' +
      "<script>alert(document.cookie)</script>";

    const html = await renderSafeMarkdown(payload, "book123");
    expect(html.toLowerCase()).not.toContain("onerror");
    expect(html.toLowerCase()).not.toContain("<script");
    expect(html.toLowerCase()).not.toContain("evil.example");
    expect(html.toLowerCase()).not.toContain("<img");
  });

  it("strips javascript: href schemes and enforces noopener noreferrer on external links", async () => {
    const md =
      "[Click me](javascript:alert(1)) and [Open Docs](https://example.com/docs)";
    const html = await renderSafeMarkdown(md, "book123");

    expect(html.toLowerCase()).not.toContain("javascript:");
    expect(html).toContain('href="https://example.com/docs"');
    expect(html).toContain('target="_blank"');
    expect(html).toContain("noopener");
    expect(html).toContain("noreferrer");
  });

  it("rewrites safe relative ./assets images to authenticated same-origin /api/assets URLs", async () => {
    const md = "![System Diagram](./assets/ch_01_img_01.webp)";
    const html = await renderSafeMarkdown(md, "book42");

    expect(html).toContain('src="/api/assets/book42/ch_01_img_01.webp"');
    expect(html).toContain('data-asset-src="/api/assets/book42/ch_01_img_01.webp"');
    expect(html).toContain('loading="lazy"');
    expect(html).toContain('decoding="async"');
    expect(html).toContain('alt="System Diagram"');
  });
});
