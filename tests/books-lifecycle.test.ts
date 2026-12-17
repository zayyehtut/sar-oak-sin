import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import JSZip from "jszip";
import sharp from "sharp";
import { afterEach, describe, expect, it } from "vitest";
import { createDatabaseHandle } from "@/db";
import { loadConfig } from "@/lib/config";
import {
  ConflictError,
  InvalidStateError,
  QuotaExceededError,
  SarOakError,
  UploadError,
} from "@/lib/errors";
import { BookService } from "@/lib/services/books";
import { LocalBlobStore } from "@/lib/storage/blobs";
import { assertUploadAllowed } from "@/lib/storage/quota";

const OWNER = "reader@example.com";

async function makeTempEnv(opts?: { chapterLeaseTtlMs?: number }) {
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
  const service = new BookService({
    db: handle.db,
    blobs,
    cfg,
    chapterLeaseTtlMs: opts?.chapterLeaseTtlMs,
  });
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
    expect(packet.sourceMd).toContain("[[IMG:1 | Architecture diagram]]");
    expect(packet.images?.[0]?.filename).toBe("ch_01_img_01.webp");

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
      newGlossaryTerms: [{ en: "Queues", my: "တန်းစီစနစ်တွေ", kind: "concept", notes: "Traffic buffer" }],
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

    // 8. Digital PDF upload + whole-book digest/configure + [[IMG:N]] 1-step finish + reader notes + quick skip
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
    expect(pdfDone.book.setupCompleted).toBe(false);

    const digested = await env.service.startBook(OWNER, {
      bookId: pdfPre.bookId,
      mode: "digest",
    });
    expect(digested.mode).toBe("digest");
    expect(digested.digest?.totalChapters).toBeGreaterThanOrEqual(1);

    const configured = await env.service.startBook(OWNER, {
      bookId: pdfPre.bookId,
      mode: "configure",
      register: "modern",
      titleMy: "PDF လမ်းညွှန်စာအုပ်",
      bookSummaryMy: "စနစ်ဒီဇိုင်းဆိုင်ရာ အနှစ်ချုပ်ဖြစ်ပါတယ်။",
      styleGuideMy: "နွေးထွေးပြီး စကားပြေပီပြင်သော အရေးအသားသုံးပါ။",
      starterGlossary: [
        { en: "PDF", my: "ပီဒီအက်ဖ်", kind: "other" },
      ],
    });
    expect(configured.book.setupCompleted).toBe(true);
    expect(configured.book.bookSummaryMy).toContain("အနှစ်ချုပ်");

    // Also test whole-book configure skip + [[IMG:1]] auto-rebind + 1-step finish on an EPUB
    const epub2Bytes = await createSampleEpub("Resilient Setup Book");
    const epub2Pre = await env.service.presignUpload(OWNER, {
      filename: "setup.epub",
      sizeBytes: epub2Bytes.byteLength,
    });
    await env.blobs.putBytes(env.cfg.uploadsBucket, epub2Pre.blobKey, epub2Bytes, "application/epub+zip");
    await env.service.completeUpload(OWNER, {
      bookId: epub2Pre.bookId,
      blobKey: epub2Pre.blobKey,
      filename: "setup.epub",
    });

    const epubDigest = await env.service.startBook(OWNER, {
      bookId: epub2Pre.bookId,
      mode: "digest",
    });
    expect(epubDigest.digest?.chapters[1]?.suggestedSkip).toBe(true);

    const epubConfig = await env.service.startBook(OWNER, {
      bookId: epub2Pre.bookId,
      mode: "configure",
      titleMy: "စနစ်ဒီဇိုင်း",
      skipChapters: [{ chapterIndex: 2, reason: "Acknowledgments skipped" }],
    });
    expect(epubConfig.skippedChapters).toEqual([2]);

    const pdfPacket = await env.service.getChunkPacket(OWNER, {
      bookId: pdfPre.bookId,
      chapterIndex: 1,
    });
    expect(pdfPacket.sourceMd).toContain("Digital PDF chapter prose");
    expect(pdfPacket.bookContext?.styleGuideMy).toContain("နွေးထွေး");

    // Reader highlight note creation & surfacing in next chunk packet + resolution via manageGlossary
    const epubPacket1 = await env.service.getChunkPacket(OWNER, {
      bookId: epub2Pre.bookId,
      chapterIndex: 1,
    });
    expect(epubPacket1.images?.[0]?.token).toBe("[[IMG:1 | Architecture diagram]]");

    const oneStepSave = await env.service.saveAndVerifyChunk(OWNER, {
      bookId: epub2Pre.bookId,
      chapterIndex: 1,
      chunkIndex: 1,
      burmeseMd:
        "# အခန်း ၁\n\n" +
        "တန်းစီစနစ်တွေက ဝန်အားတက်ချိန်မှာ ဖြတ်သန်းနှုန်းကို ထိန်းထားပေးနိုင်ပါတယ်။\n\n" +
        "[[IMG:1 | ဗိသုကာပုံ]]\n\n" +
        "အသုံးပြုသူတွေ စိတ်ချလက်ချ ဖတ်ရှုနိုင်အောင် စနစ်ကို တည်ဆောက်ထားပါတယ်။",
      finish: {
        titleMy: "အခန်း ၁။ အခြေခံ",
        recapMy: "တန်းစီစနစ်တွေက ဝန်အားကို ထိန်းပေးပုံ ဖြစ်ပါတယ်။",
        takeawaysMy: [
          "ဝန်အားထိန်းပေးနိုင်ပါတယ်။",
          "ပုံနဲ့တကွ ရှင်းပြထားပါတယ်။",
          "စနစ်တည်ငြိမ်မှု ရှိပါတယ်။",
        ],
      },
    });
    expect(oneStepSave.passedGate).toBe(true);
    expect(oneStepSave.finishedChapter?.status).toBe("ready");

    const noteCreated = await env.service.createBookReaderNote(OWNER, {
      bookId: epub2Pre.bookId,
      chapterIndex: 1,
      selectedText: "တန်းစီစနစ်တွေ",
      noteType: "glossary",
      comment: "Queue ကို တန်းစီစနစ်လို့ပဲ ဆက်သုံးပေးပါ",
    });
    expect(noteCreated.note.status).toBe("open");
    expect(noteCreated.copyPrompt).toContain(noteCreated.note.id);

    const detailWithNote = await env.service.getBookDetail(OWNER, epub2Pre.bookId);
    expect(detailWithNote.book.openNotesCount).toBe(1);
    expect(detailWithNote.readerNotes).toHaveLength(1);

    const resolvedGlossary = await env.service.manageGlossary(OWNER, {
      bookId: epub2Pre.bookId,
      action: "upsert",
      terms: [{ en: "Queues", my: "တန်းစီစနစ်", kind: "concept" }],
      styleGuideMy: "ပေါ့ပေါ့ပါးပါး မြန်မာစကားပြေ သုံးပါ",
      resolveNotes: [{ id: noteCreated.note.id, resolutionNote: "Updated glossary" }],
    });
    expect(resolvedGlossary.resolvedNotesCount).toBe(1);
    expect(resolvedGlossary.styleGuideMy).toContain("မြန်မာစကားပြေ");

    const detailResolved = await env.service.getBookDetail(OWNER, epub2Pre.bookId);
    expect(detailResolved.book.openNotesCount).toBe(0);
    expect(detailResolved.readerNotes[0]?.status).toBe("applied");

    // Quick skipChapter with omitted recapMy/takeawaysMy
    const quickSkip = await env.service.skipChapter(OWNER, {
      bookId: epub2Pre.bookId,
      chapterIndex: 2,
    });
    expect(quickSkip.status).toBe("skipped");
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

  it("prevents concurrent shadow runs from mixing chunks, polluting glossary terms, or racing chapter finish", async () => {
    async function createMultiChunkEpub(): Promise<Buffer> {
      const p1 = Array.from(
        { length: 22 },
        () =>
          "Distributed message queues stabilize bursty traffic across backend microservices so readers receive reliable updates without latency spikes."
      ).join(" ");
      const p2 = Array.from(
        { length: 22 },
        () =>
          "Structured observability metrics track request latency across every storage node while automated health probes isolate degraded shards early."
      ).join(" ");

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
    <dc:identifier id="id">urn:uuid:test-book-concurrent</dc:identifier>
    <dc:title>Concurrency Hardening</dc:title>
    <dc:creator>Leslie Lamport</dc:creator>
  </metadata>
  <manifest>
    <item id="ch1" href="ch1.xhtml" media-type="application/xhtml+xml"/>
    <item id="ch2" href="ch2.xhtml" media-type="application/xhtml+xml"/>
  </manifest>
  <spine>
    <itemref idref="ch1"/>
    <itemref idref="ch2"/>
  </spine>
</package>`
      );
      zip.file(
        "OEBPS/ch1.xhtml",
        `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml">
  <head><title>Chapter 1: Distributed Leases</title></head>
  <body>
    <h1>Chapter 1: Distributed Leases</h1>
    <p>${p1}</p>
    <p>${p2}</p>
  </body>
</html>`
      );
      zip.file(
        "OEBPS/ch2.xhtml",
        `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml">
  <head><title>Chapter 2: Consensus Logs</title></head>
  <body>
    <h1>Chapter 2: Consensus Logs</h1>
    <p>${p1}</p>
    <p>${p2}</p>
  </body>
</html>`
      );
      return zip.generateAsync({ type: "nodebuffer" });
    }

    function makeBurmeseChunk(markerSentence: string): string {
      const body = Array.from(
        { length: 42 },
        () =>
          "တန်းစီစနစ်တွေက ဝန်အားမြင့်တက်ချိန်မှာ ဖြတ်သန်းနှုန်းကို တည်ငြိမ်စေပါတယ်။"
      ).join(" ");
      return `${markerSentence}\n\n${body}`;
    }

    const env = await makeTempEnv();
    cleanups.push(async () => {
      await env.handle.close();
      await fs.rm(env.dir, { recursive: true, force: true });
    });

    const epubBytes = await createMultiChunkEpub();
    const pre = await env.service.presignUpload(OWNER, {
      filename: "concurrent.epub",
      sizeBytes: epubBytes.byteLength,
    });
    await env.blobs.putBytes(
      env.cfg.uploadsBucket,
      pre.blobKey,
      epubBytes,
      "application/epub+zip"
    );
    await env.service.completeUpload(OWNER, {
      bookId: pre.bookId,
      blobKey: pre.blobKey,
      filename: "concurrent.epub",
      register: "modern",
    });

    // 1. Simultaneous getChunkPacket on Chapter 1: exactly 1 acquires lease, 1 gets 409 chapter_locked
    const settled = await Promise.allSettled([
      env.service.getChunkPacket(OWNER, {
        bookId: pre.bookId,
        chapterIndex: 1,
        chunkWordTarget: 400,
      }),
      env.service.getChunkPacket(OWNER, {
        bookId: pre.bookId,
        chapterIndex: 1,
        chunkWordTarget: 400,
      }),
    ]);
    const fulfilled = settled.filter((r) => r.status === "fulfilled");
    const rejected = settled.filter((r) => r.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    const runAPacket1 = fulfilled[0]!.value;
    expect(runAPacket1.totalChunks).toBe(2);
    expect(runAPacket1.lockToken).toBeTruthy();
    const lockErr = rejected[0]!.reason as SarOakError;
    expect(lockErr).toBeInstanceOf(SarOakError);
    expect(lockErr.status).toBe(409);
    expect(lockErr.code).toBe("chapter_locked");

    const runAToken = runAPacket1.lockToken!;
    const runAChunk1Text = makeBurmeseChunk(
      "ပထမအစီအစဉ် အပိုင်းတစ် ဘာသာပြန်စာသား ဖြစ်ပါတယ်။"
    );
    const runAChunk2Text = makeBurmeseChunk(
      "ပထမအစီအစဉ် အပိုင်းနှစ် ဘာသာပြန်စာသား ဖြစ်ပါတယ်။"
    );
    const shadowChunk1Text = makeBurmeseChunk(
      "နောက်ကွယ်အစီအစဉ် အပိုင်းတစ် ဝင်ရောက်စွက်ဖက်စာသား ဖြစ်ပါတယ်။"
    );
    const shadowChunk2Text = makeBurmeseChunk(
      "နောက်ကွယ်အစီအစဉ် အပိုင်းနှစ် ဝင်ရောက်စွက်ဖက်စာသား ဖြစ်ပါတယ်။"
    );

    // 2. Run A saves Chunk 1 with lockToken & advances to Chunk 2
    const save1 = await env.service.saveAndVerifyChunk(OWNER, {
      bookId: pre.bookId,
      chapterIndex: 1,
      chunkIndex: 1,
      burmeseMd: runAChunk1Text,
      lockToken: runAToken,
      includeNextPacket: true,
    });
    expect(save1.passedGate).toBe(true);
    expect(save1.lockToken).toBe(runAToken);
    expect(save1.nextChunkPacket?.chunkIndex).toBe(2);
    expect(save1.nextChunkPacket?.lockToken).toBe(runAToken);

    // 3. While Run A is paused before Chunk 2, Shadow Run B cannot write chunks, glossary terms, or finish
    for (const badToken of [undefined, "wrong-shadow-token"]) {
      await expect(
        env.service.saveAndVerifyChunk(OWNER, {
          bookId: pre.bookId,
          chapterIndex: 1,
          chunkIndex: 1,
          burmeseMd: shadowChunk1Text,
          lockToken: badToken,
          newGlossaryTerms: [
            { en: "ShadowTerm", my: "စမ်းသပ်စကားလုံး", kind: "concept" },
          ],
        })
      ).rejects.toMatchObject({ status: 409, code: "chapter_locked" });

      await expect(
        env.service.saveAndVerifyChunk(OWNER, {
          bookId: pre.bookId,
          chapterIndex: 1,
          chunkIndex: 2,
          burmeseMd: shadowChunk2Text,
          lockToken: badToken,
          newGlossaryTerms: [
            { en: "ShadowTerm", my: "စမ်းသပ်စကားလုံး", kind: "concept" },
          ],
          finish: {
            titleMy: "နောက်ကွယ်ခေါင်းစဉ်",
            recapMy: "နောက်ကွယ်အနှစ်ချုပ် ဖြစ်ပါတယ်။",
            takeawaysMy: [
              "အချက် ၁ ဖြစ်ပါတယ်။",
              "အချက် ၂ ဖြစ်ပါတယ်။",
              "အချက် ၃ ဖြစ်ပါတယ်။",
            ],
          },
        })
      ).rejects.toMatchObject({ status: 409, code: "chapter_locked" });

      await expect(
        env.service.finishChapter(OWNER, {
          bookId: pre.bookId,
          chapterIndex: 1,
          titleMy: "နောက်ကွယ်ခေါင်းစဉ်",
          recapMy: "နောက်ကွယ်အနှစ်ချုပ် ဖြစ်ပါတယ်။",
          takeawaysMy: [
            "အချက် ၁ ဖြစ်ပါတယ်။",
            "အချက် ၂ ဖြစ်ပါတယ်။",
            "အချက် ၃ ဖြစ်ပါတယ်။",
          ],
          lockToken: badToken,
        })
      ).rejects.toMatchObject({ status: 409, code: "chapter_locked" });
    }

    const detailDuringPause = await env.service.getBookDetail(OWNER, pre.bookId);
    expect(detailDuringPause.glossary.map((g) => g.enTerm)).not.toContain(
      "ShadowTerm"
    );

    // 4. Run A resumes and finishes Chunk 2 cleanly with exact prose & metadata
    const save2 = await env.service.saveAndVerifyChunk(OWNER, {
      bookId: pre.bookId,
      chapterIndex: 1,
      chunkIndex: 2,
      burmeseMd: runAChunk2Text,
      lockToken: runAToken,
      finish: {
        titleMy: "အခန်း ၁။ တစ်ပြိုင်နက် စမ်းသပ်ချက်",
        recapMy: "တစ်ပြိုင်နက် လုပ်ဆောင်မှုကို စနစ်တကျ ထိန်းချုပ်ပုံ ဖြစ်ပါတယ်။",
        takeawaysMy: [
          "အစီအစဉ်တစ်ခုတည်းကပဲ အခန်းကို ပိုင်ဆိုင်ခွင့်ရပါတယ်။",
          "နောက်ကွယ်က ဝင်ရောက်စွက်ဖက်မှုကို တားဆီးနိုင်ပါတယ်။",
          "စကားလုံးအဘိဓာန် သန့်ရှင်းမှုကို ထိန်းသိမ်းနိုင်ပါတယ်။",
        ],
      },
    });
    expect(save2.passedGate).toBe(true);
    expect(save2.finishedChapter?.status).toBe("ready");

    const readerCh1 = await env.service.getReaderChapterData(OWNER, pre.bookId, 1);
    expect(readerCh1.chapter.translatedMd).toContain("ပထမအစီအစဉ် အပိုင်းတစ်");
    expect(readerCh1.chapter.translatedMd).toContain("ပထမအစီအစဉ် အပိုင်းနှစ်");
    expect(readerCh1.chapter.translatedMd).not.toContain("နောက်ကွယ်အစီအစဉ်");

    // Post-finish without reopen fails with InvalidStateError and writes zero glossary terms
    await expect(
      env.service.saveAndVerifyChunk(OWNER, {
        bookId: pre.bookId,
        chapterIndex: 1,
        chunkIndex: 2,
        burmeseMd: shadowChunk2Text,
        newGlossaryTerms: [
          { en: "PostFinishShadow", my: "နောက်ကျစကားလုံး", kind: "concept" },
        ],
      })
    ).rejects.toThrow(InvalidStateError);

    const detailAfterFinish = await env.service.getBookDetail(OWNER, pre.bookId);
    expect(detailAfterFinish.glossary.map((g) => g.enTerm)).not.toContain(
      "PostFinishShadow"
    );

    // 5 & 6. Stale lease expiry + legacy (no-token) anti-overwrite protection on short-TTL env
    const ttlEnv = await makeTempEnv({ chapterLeaseTtlMs: 25 });
    cleanups.push(async () => {
      await ttlEnv.handle.close();
      await fs.rm(ttlEnv.dir, { recursive: true, force: true });
    });

    const pre2 = await ttlEnv.service.presignUpload(OWNER, {
      filename: "ttl-concurrent.epub",
      sizeBytes: epubBytes.byteLength,
    });
    await ttlEnv.blobs.putBytes(
      ttlEnv.cfg.uploadsBucket,
      pre2.blobKey,
      epubBytes,
      "application/epub+zip"
    );
    await ttlEnv.service.completeUpload(OWNER, {
      bookId: pre2.bookId,
      blobKey: pre2.blobKey,
      filename: "ttl-concurrent.epub",
      register: "modern",
    });

    // Save Chapter 2 Chunk 1 without lockToken, let lease expire, then try overwriting Chunk 1
    const ch2Pkt = await ttlEnv.service.getChunkPacket(OWNER, {
      bookId: pre2.bookId,
      chapterIndex: 2,
      chunkWordTarget: 400,
    });
    expect(ch2Pkt.totalChunks).toBe(2);

    const ch2Save1 = await ttlEnv.service.saveAndVerifyChunk(OWNER, {
      bookId: pre2.bookId,
      chapterIndex: 2,
      chunkIndex: 1,
      burmeseMd: runAChunk1Text,
      includeNextPacket: false,
    });
    expect(ch2Save1.passedGate).toBe(true);

    await new Promise((resolve) => setTimeout(resolve, 45));

    await expect(
      ttlEnv.service.saveAndVerifyChunk(OWNER, {
        bookId: pre2.bookId,
        chapterIndex: 2,
        chunkIndex: 1,
        burmeseMd: shadowChunk1Text,
        newGlossaryTerms: [
          { en: "OverwriteTerm", my: "အစားထိုးစကားလုံး", kind: "concept" },
        ],
      })
    ).rejects.toMatchObject({ status: 409, code: "chunk_already_verified" });

    const ttlDetail = await ttlEnv.service.getBookDetail(OWNER, pre2.bookId);
    expect(ttlDetail.glossary.map((g) => g.enTerm)).not.toContain(
      "OverwriteTerm"
    );

    // Fresh run recovers Chapter 2 after lease expiry and completes cleanly
    const recoveredPkt = await ttlEnv.service.getChunkPacket(OWNER, {
      bookId: pre2.bookId,
      chapterIndex: 2,
      chunkWordTarget: 400,
    });
    expect(recoveredPkt.chunkIndex).toBe(2);
    expect(recoveredPkt.lockToken).toBeTruthy();

    const recoveredFinish = await ttlEnv.service.saveAndVerifyChunk(OWNER, {
      bookId: pre2.bookId,
      chapterIndex: 2,
      chunkIndex: 2,
      burmeseMd: runAChunk2Text,
      lockToken: recoveredPkt.lockToken,
      finish: {
        titleMy: "အခန်း ၂။ ပြန်လည်ဆက်လက်ခြင်း",
        recapMy: "သက်တမ်းကုန်ပြီးနောက် အခန်းကို ဆက်လက်ပြီးစီးနိုင်ပုံ ဖြစ်ပါတယ်။",
        takeawaysMy: [
          "သက်တမ်းကုန်သွားရင် အသစ်ပြန်စနိုင်ပါတယ်။",
          "အတည်ပြုပြီးသား အပိုင်းကို မဖျက်ဆီးပါဘူး။",
          "စနစ်တကျ ပြီးမြောက်စေပါတယ်။",
        ],
      },
    });
    expect(recoveredFinish.finishedChapter?.status).toBe("ready");
  });
});
