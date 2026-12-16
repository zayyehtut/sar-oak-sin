import JSZip from "jszip";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import {
  cleanMetadataText,
  extractEpubChapter,
  extractEpubDigest,
  inspectEpub,
} from "@/lib/epub/parser";
import { extractPdfChapter, extractPdfDigest, inspectPdf } from "@/lib/pdf/parser";

async function buildSampleEpub(): Promise<Buffer> {
  const coverPng = await sharp({
    create: {
      width: 180,
      height: 240,
      channels: 3,
      background: { r: 38, g: 93, b: 73 },
    },
  })
    .png()
    .toBuffer();

  const diagramPng = await sharp({
    create: {
      width: 220,
      height: 150,
      channels: 3,
      background: { r: 214, g: 173, b: 122 },
    },
  })
    .png()
    .toBuffer();

  const dividerPng = await sharp({
    create: {
      width: 600,
      height: 150,
      channels: 3,
      background: { r: 230, g: 224, b: 210 },
    },
  })
    .png()
    .toBuffer();

  const zip = new JSZip();
  zip.file("mimetype", "application/epub+zip", { compression: "STORE" });
  zip.file(
    "META-INF/container.xml",
    `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>`
  );

  zip.file(
    "OEBPS/content.opf",
    `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" unique-identifier="bookid" version="3.0">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="bookid">urn:uuid:12345678-1234-1234-1234-1234567890ab</dc:identifier>
    <dc:title>Systems Design for Builders</dc:title>
    <dc:creator>Ada Lovelace</dc:creator>
    <dc:description>&lt;b&gt;&amp;ldquo;A clear field manual&amp;rdquo;&lt;/b&gt; on resilient systems.</dc:description>
    <meta name="cover" content="cover-img"/>
  </metadata>
  <manifest>
    <item id="cover-img" href="images/cover.png" media-type="image/png" properties="cover-image"/>
    <item id="diag-img" href="images/diagram.png" media-type="image/png"/>
    <item id="orn-img" href="images/divider.png" media-type="image/png"/>
    <item id="cover-page" href="cover.xhtml" media-type="application/xhtml+xml"/>
    <item id="ch1" href="ch1.xhtml" media-type="application/xhtml+xml"/>
    <item id="ch2" href="ch2.xhtml" media-type="application/xhtml+xml"/>
    <item id="ack" href="ack.xhtml" media-type="application/xhtml+xml"/>
  </manifest>
  <spine>
    <itemref idref="cover-page"/>
    <itemref idref="ch1"/>
    <itemref idref="ch2"/>
    <itemref idref="ack"/>
  </spine>
</package>`
  );

  zip.file("OEBPS/images/cover.png", coverPng);
  zip.file("OEBPS/images/diagram.png", diagramPng);
  zip.file("OEBPS/images/divider.png", dividerPng);

  zip.file(
    "OEBPS/cover.xhtml",
    `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml">
  <head><title>Cover</title></head>
  <body><img src="images/cover.png" alt="Cover"/></body>
</html>`
  );

  zip.file(
    "OEBPS/ch1.xhtml",
    `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml">
  <head><title>Chapter 1: Latency and Throughput</title></head>
  <body>
    <h1>Chapter 1: Latency and Throughput</h1>
    <p>Every distributed system balances Queue Depth against Tail Latency carefully across every production service node running under heavy user load. Engineers inspect percentile latency histograms every morning to ensure background jobs never starve interactive reader queries across multiple availability zones during traffic surges. When Queue Depth grows unchecked across worker pools, tail latency spikes rapidly and downstream databases suffer cascading timeouts across every connected microservice. Careful admission control protects reliability while keeping steady throughput predictable even during unexpected holiday demand peaks.</p>
    <img src="images/divider.png" alt="Section break"/>
    <figure>
      <img src="images/diagram.png" alt="Queue Depth Diagram"/>
    </figure>
    <img src="images/divider.png" alt="Section break"/>
    <pre><code>function retry(ms) { return ms * 2; }</code></pre>
  </body>
</html>`
  );

  zip.file(
    "OEBPS/ch2.xhtml",
    `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml">
  <head><title>Chapter 2: Backpressure</title></head>
  <body>
    <h1>Chapter 2: Backpressure</h1>
    <p>Bounded queues protect memory during sudden traffic spikes across all distributed workers so downstream storage services remain healthy and responsive under pressure. Queue Depth stays stable when producers respect clear backpressure signals instead of retrying blindly inside tight loops. Teams measure Queue Depth alongside CPU utilization and socket saturation across edge proxies so operators spot bottlenecks early and maintain smooth end-to-end tail latency budgets without waking on-call engineers unnecessarily at midnight.</p>
    <img src="images/divider.png" alt="Divider"/>
  </body>
</html>`
  );

  zip.file(
    "OEBPS/ack.xhtml",
    `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml">
  <head><title>Acknowledgments</title></head>
  <body>
    <h1>Acknowledgments</h1>
    <p>Thank you very much to every engineer, editor, and early reader who generously reviewed manuscript drafts and shared thoughtful notes.</p>
  </body>
</html>`
  );

  return zip.generateAsync({ type: "nodebuffer" });
}

function pdfTextStreamObj(objId: number, lines: string[]): string {
  const ops = lines
    .map((ln, idx) => `1 0 0 1 72 ${720 - idx * 24} Tm (${ln}) Tj`)
    .join("\n");
  const stream = `BT\n/F1 12 Tf\n${ops}\nET\n`;
  const len = Buffer.byteLength(stream, "utf8");
  return `${objId} 0 obj\n<< /Length ${len} >>\nstream\n${stream}endstream\nendobj\n`;
}

function buildSamplePdf(): Buffer {
  const p1Lines = [
    "Chapter One Practical Engineering Notes for Distributed Systems Architecture",
    "Engineers build resilient cloud platforms using strict timeouts and bounded queues",
    "Predictable backpressure ensures servers gracefully handle sudden demand spikes safely",
    "Careful telemetry lets teams measure latency budgets across all downstream boundaries",
  ];
  const p2Lines = [
    "Chapter Two Observability Tracing and Fast Circuit Breakers in Production",
    "Structured logs metrics and distributed traces expose bottlenecks cleanly across calls",
    "Graceful degradation preserves core reader flows even when external providers slow down",
    "Every reliable software service pairs clear abstractions with deterministic recovery paths",
  ];

  const objects: string[] = [
    "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
    "2 0 obj\n<< /Type /Pages /Kids [3 0 R 5 0 R] /Count 2 >>\nendobj\n",
    "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 7 0 R >> >> >>\nendobj\n",
    pdfTextStreamObj(4, p1Lines),
    "5 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 6 0 R /Resources << /Font << /F1 7 0 R >> >> >>\nendobj\n",
    pdfTextStreamObj(6, p2Lines),
    "7 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
  ];

  const header = "%PDF-1.4\n";
  let offset = Buffer.byteLength(header, "utf8");
  const offsets: number[] = [0];
  const chunks: Buffer[] = [Buffer.from(header, "utf8")];

  for (const obj of objects) {
    offsets.push(offset);
    const buf = Buffer.from(obj, "utf8");
    chunks.push(buf);
    offset += buf.byteLength;
  }

  const xrefOffset = offset;
  let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i += 1) {
    xref += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  xref += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  chunks.push(Buffer.from(xref, "utf8"));
  return Buffer.concat(chunks);
}

describe("EPUB & Digital PDF parsers", () => {
  it("cleans double-encoded metadata HTML entities accurately", () => {
    expect(cleanMetadataText("&lt;b&gt;&amp;ldquo;Bold&amp;rdquo;&lt;/b&gt; &amp;amp; Clear")).toBe(
      "“Bold” & Clear"
    );
  });

  it("inspects EPUB metadata, cover image, strips repeated divider ornaments, and builds whole-book digest", async () => {
    const epubBuffer = await buildSampleEpub();
    const inspected = await inspectEpub(epubBuffer);

    expect(inspected.format).toBe("epub");
    expect(inspected.title).toBe("Systems Design for Builders");
    expect(inspected.author).toBe("Ada Lovelace");
    expect(inspected.description).toBe("“A clear field manual” on resilient systems.");
    expect(inspected.coverImage).not.toBeNull();
    expect(inspected.coverImage?.contentType).toBe("image/webp");
    expect(inspected.chapters).toHaveLength(3);
    expect(inspected.chapters[0]?.title).toContain("Latency and Throughput");

    const ch1 = await extractEpubChapter({
      buffer: epubBuffer,
      locator: inspected.chapters[0]!.locator,
      chapterIndex: 1,
      extractImages: true,
    });
    // Divider ornament repeated across spine must become --- and NOT extract as a figure asset!
    expect(ch1.assets).toHaveLength(1);
    expect(ch1.assets[0]?.filename).toBe("ch_01_img_01.webp");
    const joined = ch1.blocks.join("\n\n");
    expect(joined).toContain("---");
    expect(joined).toContain("assets/ch_01_img_01.webp");
    expect(joined).toContain("function retry(ms)");

    const digest = await extractEpubDigest(epubBuffer);
    expect(digest.totalChapters).toBe(3);
    expect(digest.chapters[2]?.suggestedSkip).toBe(true);
    expect(digest.candidateTerms.map((t) => t.term)).toContain("Queue Depth");
  });

  it("inspects digital PDF, builds digest, and extracts clean Markdown chapter blocks", async () => {
    const pdfBuffer = buildSamplePdf();
    const inspected = await inspectPdf(pdfBuffer, "Engineering Notes.pdf");

    expect(inspected.format).toBe("pdf");
    expect(inspected.totalChapters).toBeGreaterThanOrEqual(1);
    expect(inspected.chapters[0]?.startPage).toBe(1);

    const digest = await extractPdfDigest(pdfBuffer, "Engineering Notes.pdf");
    expect(digest.totalChapters).toBe(inspected.totalChapters);
    expect(digest.chapters[0]?.excerpt).toContain("Engineering");

    const ch1 = await extractPdfChapter({
      buffer: pdfBuffer,
      startPage: inspected.chapters[0]!.startPage ?? 1,
      endPage: inspected.chapters[0]!.endPage ?? 2,
      titleHint: inspected.chapters[0]!.title,
      chapterIndex: 1,
      extractImages: true,
    });
    const text = ch1.blocks.join("\n\n");
    expect(text).toContain("Practical Engineering Notes");
    expect(text).toContain("Circuit Breakers");
  });
});
