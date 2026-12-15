import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import JSZip from "jszip";
import sharp from "sharp";
import { afterEach, describe, expect, it } from "vitest";
import { createDatabaseHandle } from "@/db";
import { loadConfig } from "@/lib/config";
import { ConflictError, QuotaExceededError, UploadError } from "@/lib/errors";
import { BookService } from "@/lib/services/books";
import { LocalBlobStore } from "@/lib/storage/blobs";
import { assertUploadAllowed } from "@/lib/storage/quota";

const OWNER = "reader@example.com";

async function makeTempEnv() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "saroak-test-"));
  const handle = await createDatabaseHandle("memory://");
  const cfg = loadConfig({
    NODE_ENV: "test",
    PUBLIC_BASE_URL: "http://localhost:3000",
    DEV_AUTH_BYPASS: "true",
    DEV_OWNER_EMAIL: OWNER,
    LOCAL_BLOB_DIR: dir,
    LOCAL_UPLOAD_SECRET: "test-local-upload-secret-value-123456",
  });
  const blobs = new LocalBlobStore(dir, cfg.localUploadSecret);
  const service = new BookService({ db: handle.db, blobs, cfg });
  return { dir, handle, cfg, blobs, service };
}

async function createSampleEpub(title = "Resilient Cloud Systems"): Promise<Buffer> {
  const coverPng = await sharp({
    create: { width: 160, height: 220, channels: 3, background: { r: 40, g: 80, b: 60 } },
  })
    .png()
    .toBuffer();

  const diagramPng = await sharp({
    create: { width: 200, height: 140, channels: 3, background: { r: 210, g: 160, b: 90 } },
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
<package xmlns="http://www.idpf.org/2007/opf" unique-identifier="id" version="3.0">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="id">urn:uuid:test-book-1</dc:identifier>
    <dc:title>${title}</dc:title>
    <dc:creator>Grace Hopper</dc:creator>
    <meta name="cover" content="cover-img"/>
  </metadata>
  <manifest>
    <item id="cover-img" href="images/cover.png" media-type="image/png" properties="cover-image"/>
    <item id="diag-img" href="images/arch.png" media-type="image/png"/>
    <item id="ch1" href="ch1.xhtml" media-type="application/xhtml+xml"/>
    <item id="ch2" href="ch2.xhtml" media-type="application/xhtml+xml"/>
  </manifest>
  <spine>
    <itemref idref="ch1"/>
    <itemref idref="ch2"/>
  </spine>
</package>`
  );
  zip.file("OEBPS/images/cover.png", coverPng);
  zip.file("OEBPS/images/arch.png", diagramPng);
  zip.file(
    "OEBPS/ch1.xhtml",
    `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml">
  <head><title>Chapter 1: Foundations</title></head>
  <body>
    <h1>Chapter 1: Foundations</h1>
    <p>Queues stabilize throughput under bursty traffic across microservice boundaries so downstream services keep working reliably for every connected reader.</p>
    <img src="images/arch.png" alt="Architecture diagram"/>
  </body>
</html>`
  );
  zip.file(
    "OEBPS/ch2.xhtml",
    `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml">
  <head><title>Chapter 2: Preface Notes</title></head>
  <body>
    <h1>Chapter 2: Preface Notes</h1>
    <p>Short acknowledgments and background reading guide explaining how to navigate technical chapters, glossary concepts, and practical takeaways in everyday work.</p>
  </body>
</html>`
  );
  return zip.generateAsync({ type: "nodebuffer" });
}

function createSamplePdf(): Buffer {
  const lines = [
    "Digital PDF chapter prose ready for Burmese translation across all devices.",
    "Careful engineering craftsmanship keeps distributed workflows simple and fast.",
    "Clear examples help readers retain core architecture concepts reliably over time.",
    "Every chapter supports instant original reading and one-tap Gemini translation handoff.",
  ];
  const ops = lines
    .map((ln, idx) => `1 0 0 1 72 ${720 - idx * 24} Tm (${ln}) Tj`)
    .join("\n");
  const stream = `BT\n/F1 12 Tf\n${ops}\nET\n`;
  const len = Buffer.byteLength(stream, "utf8");

  const objects: string[] = [
    "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
    "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
    "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n",
    `4 0 obj\n<< /Length ${len} >>\nstream\n${stream}endstream\nendobj\n`,
    "5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
  ];
  const header = "%PDF-1.4\n";
  let offset = Buffer.byteLength(header, "utf8");
  const offsets: number[] = [0];
  const parts: Buffer[] = [Buffer.from(header, "utf8")];
  for (const obj of objects) {
    offsets.push(offset);
    const b = Buffer.from(obj, "utf8");
    parts.push(b);
    offset += b.byteLength;
  }
  const xrefStart = offset;
  let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i += 1) {
    xref += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  xref += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  parts.push(Buffer.from(xref, "utf8"));
  return Buffer.concat(parts);
}

const cleanups: Array<() => Promise<void>> = [];

afterEach(async () => {
  while (cleanups.length > 0) {
    const fn = cleanups.pop();
    if (fn) await fn();
  }
});

describe("BookService full lifecycle against PGlite + LocalBlobStore", () => {
  it("handles presign -> upload -> complete idempotency, retry safety, translation, reopen, skip, read, archive, and PDF support", async () => {
    const env = await makeTempEnv();
    cleanups.push(async () => {
      await env.handle.close();
      await fs.rm(env.dir, { recursive: true, force: true });
    });

    const epubBytes = await createSampleEpub();

    // 1. Presign & upload EPUB
    const pre = await env.service.presignUpload(OWNER, {
      filename: "resilient.epub",
      sizeBytes: epubBytes.byteLength,
      contentType: "application/epub+zip",
    });
    await env.blobs.putBytes(env.cfg.uploadsBucket, pre.blobKey, epubBytes, "application/epub+zip");

    const done1 = await env.service.completeUpload(OWNER, {
      bookId: pre.bookId,
      blobKey: pre.blobKey,
      filename: "resilient.epub",
      register: "modern",
    });
    expect(done1.alreadyCompleted).toBe(false);
    expect(done1.book.coverUrl).toBe(`/api/assets/${pre.bookId}/cover.webp`);
    expect(done1.book.totalChapters).toBe(2);

    // 2. Idempotent retry must NOT delete committed blob
    const doneRetry = await env.service.completeUpload(OWNER, {
      bookId: pre.bookId,
      blobKey: pre.blobKey,
      filename: "resilient.epub",
    });
    expect(doneRetry.alreadyCompleted).toBe(true);
    expect(await env.blobs.headSize(env.cfg.uploadsBucket, pre.blobKey)).toBe(
      epubBytes.byteLength
    );

    // Same bookId + different blobKey throws ConflictError
    await expect(
      env.service.completeUpload(OWNER, {
        bookId: pre.bookId,
        blobKey: `source/${pre.bookId}/other.epub`,
      })
    ).rejects.toThrow(ConflictError);

    // 3. Corrupt file cleanup on failure doesn't poison future uploads
    const badPre = await env.service.presignUpload(OWNER, {
      filename: "broken.epub",
      sizeBytes: 12,
    });
    await env.blobs.putBytes(env.cfg.uploadsBucket, badPre.blobKey, Buffer.from("not-a-zip!!"), "application/epub+zip");
    await expect(
      env.service.completeUpload(OWNER, {
        bookId: badPre.bookId,
        blobKey: badPre.blobKey,
        filename: "broken.epub",
      })
    ).rejects.toThrow(UploadError);
    await expect(
      env.blobs.headSize(env.cfg.uploadsBucket, badPre.blobKey)
    ).rejects.toThrow();

    // 4. Start book & fetch packet for ch1
    const started = await env.service.startBook(OWNER, {
      bookId: pre.bookId,
      register: "modern",
      titleMy: "ခံနိုင်ရည်ရှိတဲ့ စနစ်တွေ",
    });
    expect(started.book.status).toBe("reading");

    const packet = await env.service.getChunkPacket(OWNER, {
      bookId: pre.bookId,
      chapterIndex: 1,
    });
    expect(packet.sourceMd).toContain("assets/ch_01_img_01.webp");

    // Translate ch1 preserving diagram link & pure modern register
    const burmeseChunk =
      "# အခန်း ၁။ အခြေခံသဘောတရားတွေ\n\n" +
      "မိုက်ခရိုဆားဗစ် နယ်နိမိတ်တွေကြား ဝန်ပိုကျရောက်ချိန်မှာ တန်းစီစနစ်တွေက ဖြတ်သန်းနှုန်းကို တည်ငြိမ်စေပါတယ်။ " +
      "အောက်ပါပုံထဲမှာ ဗိသုကာပုံစံကို ကြည့်ရှုနိုင်ပါတယ်။\n\n" +
      "![ဗိသုကာပုံ](assets/ch_01_img_01.webp)\n\n" +
      "စနစ်ဒီဇိုင်း ကောင်းမွန်တာကြောင့် အသုံးပြုသူတွေ နှောင့်နှေးမှုမရှိဘဲ ဆက်တိုက်အသုံးပြုနိုင်ပါတယ်။";

    const verified = await env.service.saveAndVerifyChunk(OWNER, {
      bookId: pre.bookId,
      chapterIndex: 1,
      chunkIndex: 1,
      burmeseMd: burmeseChunk,
      newGlossaryTerms: [{ en: "Queues", my: "တန်းစီစနစ်တွေ", notes: "Traffic buffer" }],
      includeNextPacket: true,
    });
    expect(verified.passedGate).toBe(true);
    expect(verified.nextChunkPacket).toBeNull();

    const finished = await env.service.finishChapter(OWNER, {
      bookId: pre.bookId,
      chapterIndex: 1,
      titleMy: "အခန်း ၁။ အခြေခံသဘောတရားတွေ",
      recapMy: "တန်းစီစနစ်တွေက ဝန်အားမြင့်တက်ချိန်မှာ စနစ်တည်ငြိမ်စေပုံကို ရှင်းပြထားပါတယ်။",
      takeawaysMy: [
        "တန်းစီစနစ်တွေက traffic spike ကို ထိန်းပေးနိုင်ပါတယ်။",
        "မိုက်ခရိုဆားဗစ်ကြား ချိတ်ဆက်မှု ခိုင်မာစေပါတယ်။",
        "စနစ်တည်ငြိမ်ဖို့ ဗိသုကာဒီဇိုင်း အရေးကြီးပါတယ်။",
      ],
    });
    expect(finished.status).toBe("ready");
    expect(finished.nextUntranslatedChapter).toBe(2);

    // 5. Reopen & polish finished chapter
    const reopened = await env.service.saveAndVerifyChunk(OWNER, {
      bookId: pre.bookId,
      chapterIndex: 1,
      chunkIndex: 1,
      burmeseMd: burmeseChunk + "\n\nထပ်မံဖြည့်စွက်ချက်နဲ့ ပိုမိုပြည့်စုံစေပါတယ်။",
      reopen: true,
    });
    expect(reopened.passedGate).toBe(true);
    await env.service.finishChapter(OWNER, {
      bookId: pre.bookId,
      chapterIndex: 1,
      titleMy: "အခန်း ၁။ အခြေခံသဘောတရားတွေ",
      recapMy: "တန်းစီစနစ်တွေအကြောင်း ပြန်လည်ပြင်ဆင်ပြီး အနှစ်ချုပ်။",
      takeawaysMy: [
        "အချက် ၁။ တန်းစီစနစ် တည်ငြိမ်တာ။",
        "အချက် ၂။ ဝန်အား မျှဝေတာ။",
        "အချက် ၃။ စနစ် ခံနိုင်ရည်ရှိတာ။",
      ],
    });

    // 6. Verify asset bytes & original chapter access
    const coverAsset = await env.service.getAssetBytes(OWNER, pre.bookId, "cover.webp");
    expect(coverAsset.contentType).toBe("image/webp");
    expect(coverAsset.bytes.byteLength).toBeGreaterThan(20);

    const origCh2 = await env.service.getOriginalChapter(OWNER, pre.bookId, 2);
    expect(origCh2.sourceMd).toContain("Short acknowledgments");

    // 7. Skip chapter 2 + mark ch1 read + archive book
    await env.service.skipChapter(OWNER, {
      bookId: pre.bookId,
      chapterIndex: 2,
      titleMy: "အခန်း ၂။ ကျေးဇူးတင်စကား",
      recapMy: "ကျေးဇူးတင်လွှာနဲ့ နိဒါန်းမှတ်စု အကျဉ်းချုပ် ဖြစ်ပါတယ်။",
      takeawaysMy: [
        "စာအုပ်ပြုစုရာမှာ ပါဝင်သူတွေကို ကျေးဇူးတင်စကား။",
        "လက်တွေ့ အတွေ့အကြုံတွေကို အခြေခံထားပါတယ်။",
        "နောက်အခန်းတွေဆီ တိုက်ရိုက်သွားနိုင်ပါတယ်။",
      ],
    });

    const readRes = await env.service.markRead(OWNER, pre.bookId, 1, 92);
    expect(readRes.lastReadChapter).toBe(1);
    expect(readRes.lastReadScrollPct).toBe(92);

    const archived = await env.service.archiveBook(OWNER, pre.bookId);
    expect(archived.status).toBe("archived");
    await expect(
      env.blobs.headSize(env.cfg.uploadsBucket, pre.blobKey)
    ).rejects.toThrow();

    // 8. Digital PDF upload & extraction works identically
    const pdfBytes = createSamplePdf();
    const pdfPre = await env.service.presignUpload(OWNER, {
      filename: "manual.pdf",
      sizeBytes: pdfBytes.byteLength,
      contentType: "application/pdf",
    });
    await env.blobs.putBytes(env.cfg.uploadsBucket, pdfPre.blobKey, pdfBytes, "application/pdf");
    const pdfDone = await env.service.completeUpload(OWNER, {
      bookId: pdfPre.bookId,
      blobKey: pdfPre.blobKey,
      filename: "manual.pdf",
    });
    expect(pdfDone.book.format).toBe("pdf");
    const pdfPacket = await env.service.getChunkPacket(OWNER, {
      bookId: pdfPre.bookId,
      chapterIndex: 1,
    });
    expect(pdfPacket.sourceMd).toContain("Digital PDF chapter prose");
  });

  it("enforces 5-active-raw-book cap, recovers slot on deleteBook, and enforces 95% ceiling", async () => {
    const env = await makeTempEnv();
    cleanups.push(async () => {
      await env.handle.close();
      await fs.rm(env.dir, { recursive: true, force: true });
    });

    const epubBytes = await createSampleEpub("Quota Test Book");
    const createdIds: string[] = [];

    for (let i = 0; i < 5; i += 1) {
      const pre = await env.service.presignUpload(OWNER, {
        filename: `book-${i}.epub`,
        sizeBytes: epubBytes.byteLength,
      });
      await env.blobs.putBytes(env.cfg.uploadsBucket, pre.blobKey, epubBytes, "application/epub+zip");
      await env.service.completeUpload(OWNER, {
        bookId: pre.bookId,
        blobKey: pre.blobKey,
        filename: `book-${i}.epub`,
      });
      createdIds.push(pre.bookId);
    }

    // 6th active raw upload must fail
    await expect(
      env.service.presignUpload(OWNER, {
        filename: "book-6.epub",
        sizeBytes: epubBytes.byteLength,
      })
    ).rejects.toThrow(QuotaExceededError);

    // Deleting one book frees the slot & deletes its blobs
    const del = await env.service.deleteBook(OWNER, createdIds[0]!);
    expect(del.bookId).toBe(createdIds[0]);

    const pre6 = await env.service.presignUpload(OWNER, {
      filename: "book-6.epub",
      sizeBytes: epubBytes.byteLength,
    });
    expect(pre6.bookId).toBeTruthy();

    // Verify hard 95% ceiling blocks oversized uploads cleanly
    await expect(
      assertUploadAllowed(env.handle.db, OWNER, 1024 * 1024 * 1024, {
        maxDbMb: 512,
        maxObjectMb: 1024,
        maxActiveRawBooks: 10,
        maxUploadBytes: 2 * 1024 * 1024 * 1024,
        warningRatio: 0.8,
        blockRatio: 0.95,
      })
    ).rejects.toThrow(QuotaExceededError);
  });
});
