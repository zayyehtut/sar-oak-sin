import path from "node:path";
import * as cheerio from "cheerio";
import { XMLParser } from "fast-xml-parser";
import JSZip from "jszip";
import sharp from "sharp";
import type { CoverPalette } from "@/db/schema";
import { UploadError } from "@/lib/errors";

interface DomNode {
  type: string;
  data?: string;
  tagName?: string;
  children?: DomNode[];
}

interface DomElement extends DomNode {
  type: "tag";
  tagName: string;
  children: DomNode[];
}

const MIN_IMAGE_DIM = 100;
const MAX_UNCOMPRESSED_ZIP_BYTES = 160 * 1024 * 1024;
const MAX_ZIP_ENTRIES = 6000;

const PALETTES: CoverPalette[] = [
  "jade",
  "lacquer",
  "indigo",
  "ochre",
  "plum",
  "teak",
];

export interface ParsedChapterMeta {
  index: number;
  title: string;
  wordCount: number;
  imageCount: number;
  locator: string;
  startPage: number | null;
  endPage: number | null;
}

export interface ParsedBookInspect {
  title: string;
  author: string;
  description: string;
  format: "epub" | "pdf";
  totalChapters: number;
  totalWords: number;
  coverImage: {
    buffer: Buffer;
    contentType: "image/webp";
    filename: string;
  } | null;
  coverPalette: CoverPalette;
  chapters: ParsedChapterMeta[];
}

export interface ExtractedChapterAsset {
  filename: string;
  relPath: string;
  buffer: Buffer;
  contentType: "image/webp";
  sizeBytes: number;
}

export interface ExtractedChapterContent {
  headingTitle: string;
  blocks: string[];
  assets: ExtractedChapterAsset[];
}

interface ManifestItem {
  id: string;
  href: string;
  mediaType: string;
  properties: string;
}

export function chooseCoverPalette(seed: string): CoverPalette {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return PALETTES[hash % PALETTES.length] ?? "jade";
}

function assertSafeXml(xmlText: string, label: string): void {
  if (/<!ENTITY\b/i.test(xmlText) || /<!DOCTYPE\b[^>]*\[/i.test(xmlText)) {
    throw new UploadError(
      `Unsafe XML declarations detected in EPUB (${label}).`
    );
  }
}

function createXmlParser(): XMLParser {
  return new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: "@_",
    removeNSPrefix: true,
    processEntities: false,
    trimValues: true,
    parseTagValue: false,
    isArray: (tagName) =>
      [
        "rootfile",
        "item",
        "itemref",
        "nav",
        "navPoint",
        "meta",
        "title",
        "creator",
        "description",
      ].includes(tagName),
  });
}

function toPosixNorm(baseDir: string, relHref: string): string {
  const decoded = decodeURIComponentSafe(relHref.split("#")[0] ?? "");
  if (!decoded) return "";
  const joined = baseDir ? path.posix.join(baseDir, decoded) : decoded;
  return path.posix.normalize(joined).replace(/^\/+/, "");
}

function decodeURIComponentSafe(val: string): string {
  try {
    return decodeURIComponent(val);
  } catch {
    return val;
  }
}

function textOfNode(val: unknown): string {
  if (typeof val === "string" || typeof val === "number") {
    return String(val).trim();
  }
  if (Array.isArray(val)) {
    for (const item of val) {
      const t = textOfNode(item);
      if (t) return t;
    }
    return "";
  }
  if (val && typeof val === "object") {
    const rec = val as Record<string, unknown>;
    if ("#text" in rec) return textOfNode(rec["#text"]);
  }
  return "";
}

async function openValidatedEpubZip(buffer: Buffer | Uint8Array): Promise<JSZip> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(buffer);
  } catch (err) {
    throw new UploadError(`Invalid or corrupted EPUB archive: ${String(err)}`);
  }

  const entries = Object.values(zip.files);
  if (entries.length > MAX_ZIP_ENTRIES) {
    throw new UploadError("EPUB archive contains too many entries.");
  }

  let totalEstimatedBytes = 0;
  for (const entry of entries) {
    const name = entry.name;
    if (
      name.startsWith("/") ||
      name.startsWith("\\") ||
      name.includes("..") ||
      name.includes("\0")
    ) {
      throw new UploadError(`Unsafe zip path in EPUB: ${name}`);
    }
    const internal = entry as unknown as {
      _data?: { uncompressedSize?: number };
    };
    totalEstimatedBytes += Number(internal._data?.uncompressedSize ?? 0);
    if (totalEstimatedBytes > MAX_UNCOMPRESSED_ZIP_BYTES) {
      throw new UploadError("EPUB uncompressed contents exceed safety limit.");
    }
  }
  return zip;
}

function findZipEntry(zip: JSZip, targetPath: string): JSZip.JSZipObject | null {
  const direct = zip.file(targetPath);
  if (direct) return direct;
  const lower = targetPath.toLowerCase();
  for (const [name, obj] of Object.entries(zip.files)) {
    if (!obj.dir && name.toLowerCase() === lower) {
      return obj;
    }
  }
  return null;
}

interface ParsedEpubPackage {
  opfDir: string;
  title: string;
  author: string;
  description: string;
  manifest: Map<string, ManifestItem>;
  spineHrefs: string[];
  tocMap: Map<string, string>;
  coverHref: string | null;
}

async function parseEpubPackage(zip: JSZip): Promise<ParsedEpubPackage> {
  const containerFile = findZipEntry(zip, "META-INF/container.xml");
  if (!containerFile) {
    throw new UploadError("EPUB missing META-INF/container.xml");
  }
  const containerXml = await containerFile.async("string");
  assertSafeXml(containerXml, "META-INF/container.xml");

  const parser = createXmlParser();
  const containerDoc = parser.parse(containerXml) as Record<string, unknown>;
  const container = containerDoc.container as Record<string, unknown> | undefined;
  const rootfilesObj = container?.rootfiles as Record<string, unknown> | undefined;
  const rootfiles = (rootfilesObj?.rootfile as Array<Record<string, unknown>>) ?? [];
  const opfPath = String(rootfiles[0]?.["@_full-path"] ?? "").trim();
  if (!opfPath) {
    throw new UploadError("EPUB missing OPF rootfile path.");
  }

  const opfFile = findZipEntry(zip, opfPath);
  if (!opfFile) {
    throw new UploadError(`EPUB missing OPF package: ${opfPath}`);
  }
  const opfXml = await opfFile.async("string");
  assertSafeXml(opfXml, opfPath);
  const opfDir = path.posix.dirname(opfPath) === "." ? "" : path.posix.dirname(opfPath);

  const opfDoc = parser.parse(opfXml) as Record<string, unknown>;
  const pkg = (opfDoc.package as Record<string, unknown>) ?? {};
  const metadata = (pkg.metadata as Record<string, unknown>) ?? {};
  const manifestObj = (pkg.manifest as Record<string, unknown>) ?? {};
  const spineObj = (pkg.spine as Record<string, unknown>) ?? {};

  const title = textOfNode(metadata.title) || "Untitled Book";
  const author = textOfNode(metadata.creator) || "";
  const description = textOfNode(metadata.description) || "";

  let coverIdFromMeta = "";
  const metaList = Array.isArray(metadata.meta)
    ? (metadata.meta as Array<Record<string, unknown>>)
    : [];
  for (const m of metaList) {
    if (String(m["@_name"] ?? "").toLowerCase() === "cover") {
      coverIdFromMeta = String(m["@_content"] ?? "").trim();
      break;
    }
  }

  const manifest = new Map<string, ManifestItem>();
  const rawItems = Array.isArray(manifestObj.item)
    ? (manifestObj.item as Array<Record<string, unknown>>)
    : [];

  let coverHref: string | null = null;
  for (const rawItem of rawItems) {
    const id = String(rawItem["@_id"] ?? "").trim();
    const rawHref = String(rawItem["@_href"] ?? "").trim();
    const href = toPosixNorm(opfDir, rawHref);
    const mediaType = String(rawItem["@_media-type"] ?? "").trim();
    const properties = String(rawItem["@_properties"] ?? "").trim();
    if (!id || !href) continue;
    const item: ManifestItem = { id, href, mediaType, properties };
    manifest.set(id, item);

    const propsTokens = properties.split(/\s+/);
    if (propsTokens.includes("cover-image")) {
      coverHref = href;
    } else if (!coverHref && coverIdFromMeta && id === coverIdFromMeta && mediaType.startsWith("image/")) {
      coverHref = href;
    }
  }

  if (!coverHref) {
    for (const item of manifest.values()) {
      if (
        item.mediaType.startsWith("image/") &&
        !item.mediaType.includes("svg") &&
        /(?:^|\/)cover(?:[-_.]|$)/i.test(`${item.id} ${item.href}`)
      ) {
        coverHref = item.href;
        break;
      }
    }
  }

  const rawSpineRefs = Array.isArray(spineObj.itemref)
    ? (spineObj.itemref as Array<Record<string, unknown>>)
    : [];
  const spineHrefs: string[] = [];
  for (const itemref of rawSpineRefs) {
    const idref = String(itemref["@_idref"] ?? "").trim();
    const linear = String(itemref["@_linear"] ?? "yes").trim().toLowerCase();
    if (!idref || linear === "no") continue;
    const mItem = manifest.get(idref);
    if (mItem) spineHrefs.push(mItem.href);
  }

  const tocMap = new Map<string, string>();

  // EPUB 3 Nav TOC
  for (const item of manifest.values()) {
    if (item.properties.split(/\s+/).includes("nav")) {
      const navFile = findZipEntry(zip, item.href);
      if (navFile) {
        try {
          const navHtml = await navFile.async("string");
          assertSafeXml(navHtml, item.href);
          const navDir =
            path.posix.dirname(item.href) === "." ? "" : path.posix.dirname(item.href);
          const $ = cheerio.load(navHtml, { xml: false });
          const navEl =
            $('nav[epub\\:type="toc"], nav[role="doc-toc"], nav').first();
          navEl.find("a").each((_, anchor) => {
            const hrefRaw = $(anchor).attr("href") ?? "";
            const label = $(anchor).text().replace(/\s+/g, " ").trim();
            if (hrefRaw && label) {
              const full = toPosixNorm(navDir, hrefRaw);
              if (full && !tocMap.has(full)) tocMap.set(full, label);
            }
          });
        } catch {
          // ignore malformed nav
        }
      }
      break;
    }
  }

  // NCX fallback
  if (tocMap.size === 0) {
    const ncxId = String(spineObj["@_toc"] ?? "").trim();
    let ncxHref = ncxId ? manifest.get(ncxId)?.href ?? "" : "";
    if (!ncxHref) {
      for (const item of manifest.values()) {
        if (item.mediaType.includes("ncx")) {
          ncxHref = item.href;
          break;
        }
      }
    }
    if (ncxHref) {
      const ncxFile = findZipEntry(zip, ncxHref);
      if (ncxFile) {
        try {
          const ncxXml = await ncxFile.async("string");
          assertSafeXml(ncxXml, ncxHref);
          const ncxDir =
            path.posix.dirname(ncxHref) === "." ? "" : path.posix.dirname(ncxHref);
          const $ = cheerio.load(ncxXml, { xml: true });
          $("navPoint").each((_, np) => {
            const label = $(np).children("navLabel").text().replace(/\s+/g, " ").trim();
            const src = $(np).children("content").attr("src") ?? "";
            if (label && src) {
              const full = toPosixNorm(ncxDir, src);
              if (full && !tocMap.has(full)) tocMap.set(full, label);
            }
          });
        } catch {
          // ignore malformed NCX
        }
      }
    }
  }

  return {
    opfDir,
    title,
    author,
    description,
    manifest,
    spineHrefs,
    tocMap,
    coverHref,
  };
}

async function convertToSafeWebp(
  rawBytes: Buffer,
  options: { maxWidth?: number; maxHeight?: number; minDim?: number } = {}
): Promise<{ buffer: Buffer; width: number; height: number } | null> {
  try {
    const meta = await sharp(rawBytes).metadata();
    const w = meta.width ?? 0;
    const h = meta.height ?? 0;
    if (!w || !h) return null;
    if (options.minDim && (w < options.minDim || h < options.minDim)) {
      return null;
    }
    let pipeline = sharp(rawBytes);
    if (options.maxWidth || options.maxHeight) {
      pipeline = pipeline.resize(options.maxWidth, options.maxHeight, {
        fit: "inside",
        withoutEnlargement: true,
      });
    }
    const out = await pipeline.webp({ quality: 82 }).toBuffer();
    return { buffer: out, width: w, height: h };
  } catch {
    return null;
  }
}

export async function extractXhtmlBlocks(input: {
  xhtmlBytes: Buffer | string;
  docHref: string;
  zip?: JSZip | null;
  extractImages?: boolean;
  chapterIndex?: number;
}): Promise<ExtractedChapterContent & { imageCount: number }> {
  const xhtmlText =
    typeof input.xhtmlBytes === "string"
      ? input.xhtmlBytes
      : input.xhtmlBytes.toString("utf8");
  assertSafeXml(xhtmlText, input.docHref);

  const $ = cheerio.load(xhtmlText, { xml: false });
  const docDir =
    path.posix.dirname(input.docHref) === "." ? "" : path.posix.dirname(input.docHref);
  const blocks: string[] = [];
  const assets: ExtractedChapterAsset[] = [];
  let headingTitle = "";
  let imageCounter = 0;

  const pendingImages: Array<{ src: string; alt: string; placeholderIndex: number }> = [];

  function queueImage(srcRaw: string, altRaw: string): void {
    const src = srcRaw.trim();
    if (!src || !input.zip) return;
    const placeholderIndex = blocks.length;
    blocks.push(`__IMAGE_PLACEHOLDER_${pendingImages.length}__`);
    pendingImages.push({ src, alt: altRaw, placeholderIndex });
  }

  function renderInline(el: DomNode): string {
    if (el.type === "text") {
      return el.data ?? "";
    }
    if (el.type !== "tag") {
      return "";
    }
    const domEl = el as DomElement;
    const tag = domEl.tagName.toLowerCase();
    if (tag === "script" || tag === "style" || tag === "head") return "";
    if (tag === "br") return "\n";
    if (tag === "img") {
      const src = $(domEl as never).attr("src") ?? "";
      const alt = ($(domEl as never).attr("alt") ?? "").replace(/\s+/g, " ").trim();
      queueImage(src, alt);
      return "";
    }

    const inner = (domEl.children ?? []).map(renderInline).join("");
    const trimmed = inner.trim();
    if ((tag === "em" || tag === "i") && trimmed) {
      return `*${trimmed}*`;
    }
    if ((tag === "strong" || tag === "b") && trimmed) {
      return `**${trimmed}**`;
    }
    if (tag === "code" && trimmed) {
      return `\`${trimmed}\``;
    }
    if (tag === "a" && trimmed) {
      const href = ($(domEl as never).attr("href") ?? "").trim();
      if (/^https?:\/\//i.test(href)) {
        return `[${trimmed}](${href})`;
      }
    }
    return inner;
  }

  const BLOCK_TAGS = new Set([
    "p",
    "h1",
    "h2",
    "h3",
    "h4",
    "h5",
    "h6",
    "li",
    "blockquote",
    "pre",
    "figcaption",
    "caption",
  ]);

  function walk(node: DomNode): void {
    if (node.type !== "tag") return;
    const domEl = node as DomElement;
    const tag = domEl.tagName.toLowerCase();
    if (tag === "script" || tag === "style" || tag === "head") return;

    if (tag === "img") {
      const src = $(domEl as never).attr("src") ?? "";
      const alt = ($(domEl as never).attr("alt") ?? "").replace(/\s+/g, " ").trim();
      queueImage(src, alt);
      return;
    }

    if (tag === "image") {
      const href =
        $(domEl as never).attr("xlink:href") ?? $(domEl as never).attr("href") ?? "";
      queueImage(href, "");
      return;
    }

    if (tag === "table") {
      const rowsMd: string[] = [];
      $(domEl as never)
        .find("tr")
        .each((_, tr) => {
          const cells: string[] = [];
          $(tr)
            .children("td, th")
            .each((__, td) => {
              const cellText = renderInline(td as unknown as DomNode).replace(/\s+/g, " ").trim();
              cells.push(cellText.replace(/\|/g, "\\|"));
            });
          if (cells.length > 0) {
            rowsMd.push(`| ${cells.join(" | ")} |`);
          }
        });
      if (rowsMd.length > 0 && rowsMd[0]) {
        const ncols = rowsMd[0].split("|").length - 2;
        if (ncols > 0) {
          rowsMd.splice(1, 0, `| ${Array(ncols).fill("---").join(" | ")} |`);
        }
        blocks.push(rowsMd.join("\n"));
      }
      return;
    }

    if (BLOCK_TAGS.has(tag)) {
      if (tag === "blockquote") {
        const hasChildBlocks = (domEl.children ?? []).some(
          (c: DomNode) => c.type === "tag" && BLOCK_TAGS.has((c as DomElement).tagName.toLowerCase())
        );
        if (hasChildBlocks) {
          for (const c of domEl.children ?? []) walk(c);
          return;
        }
      }

      if (tag === "pre") {
        // Keep entire <pre> as ONE atomic block (preserving blank lines inside fences!)
        const rawPre = $(domEl as never).text().replace(/^\n+|\n+$/g, "");
        if (rawPre.trim()) {
          blocks.push(`\`\`\`\n${rawPre}\n\`\`\``);
        }
        return;
      }

      const txt = renderInline(domEl).replace(/\s+/g, " ").trim();
      if (!txt) return;

      if (/^h[1-6]$/.test(tag)) {
        const lvl = Math.min(4, Math.max(1, Number(tag.slice(1))));
        if (!headingTitle) {
          headingTitle = txt.replace(/[*`]/g, "");
        }
        blocks.push(`${"#".repeat(lvl)} ${txt}`);
      } else if (tag === "li") {
        blocks.push(`- ${txt}`);
      } else if (tag === "blockquote") {
        blocks.push(`> ${txt}`);
      } else {
        blocks.push(txt);
      }
      return;
    }

    for (const child of domEl.children ?? []) {
      walk(child);
    }
  }

  const rootChildren = $.root().children().toArray();
  for (const child of rootChildren) {
    walk(child as unknown as DomNode);
  }

  // Resolve queued images asynchronously with sharp validation
  const chIdx = input.chapterIndex ?? 1;
  for (let i = 0; i < pendingImages.length; i += 1) {
    const item = pendingImages[i]!;
    let replacement = "";
    if (input.zip) {
      const fullSrc = toPosixNorm(docDir, item.src);
      const entry = findZipEntry(input.zip, fullSrc);
      if (entry) {
        const rawImg = await entry.async("nodebuffer");
        const converted = await convertToSafeWebp(rawImg, {
          minDim: MIN_IMAGE_DIM,
          maxWidth: 1400,
        });
        if (converted) {
          imageCounter += 1;
          if (input.extractImages) {
            const fname = `ch_${String(chIdx).padStart(2, "0")}_img_${String(imageCounter).padStart(2, "0")}.webp`;
            const rel = `assets/${fname}`;
            assets.push({
              filename: fname,
              relPath: rel,
              buffer: converted.buffer,
              contentType: "image/webp",
              sizeBytes: converted.buffer.byteLength,
            });
            const cap = item.alt ? ` — ${item.alt}` : "";
            replacement = `![${item.alt || "Illustration"}](${rel})\n<!-- IMAGE: ${rel} (${converted.width}x${converted.height})${cap} -->`;
          }
        }
      }
    }
    const idxInBlocks = blocks.indexOf(`__IMAGE_PLACEHOLDER_${i}__`);
    if (idxInBlocks >= 0) {
      if (replacement) {
        blocks[idxInBlocks] = replacement;
      } else {
        blocks.splice(idxInBlocks, 1);
      }
    }
  }

  return {
    headingTitle,
    blocks: blocks.filter((b) => b.trim().length > 0),
    assets,
    imageCount: imageCounter,
  };
}

export async function inspectEpub(buffer: Buffer | Uint8Array): Promise<ParsedBookInspect> {
  const zip = await openValidatedEpubZip(buffer);
  const pkg = await parseEpubPackage(zip);

  let coverImage: ParsedBookInspect["coverImage"] = null;
  if (pkg.coverHref) {
    const coverEntry = findZipEntry(zip, pkg.coverHref);
    if (coverEntry) {
      const rawCover = await coverEntry.async("nodebuffer");
      const converted = await convertToSafeWebp(rawCover, {
        maxWidth: 600,
        maxHeight: 900,
        minDim: 80,
      });
      if (converted) {
        coverImage = {
          buffer: converted.buffer,
          contentType: "image/webp",
          filename: "cover.webp",
        };
      }
    }
  }

  const chapters: ParsedChapterMeta[] = [];
  let totalWords = 0;
  let chIdx = 0;

  for (let spinePos = 0; spinePos < pkg.spineHrefs.length; spinePos += 1) {
    const href = pkg.spineHrefs[spinePos]!;
    const entry = findZipEntry(zip, href);
    if (!entry) continue;

    const rawBytes = await entry.async("nodebuffer");
    const extracted = await extractXhtmlBlocks({
      xhtmlBytes: rawBytes,
      docHref: href,
      zip,
      extractImages: false,
    });

    const text = extracted.blocks.join("\n\n");
    const wc = text.split(/\s+/).filter(Boolean).length;
    const tocTitle = pkg.tocMap.get(href) ?? "";

    // Skip empty/tiny entries AND cover-image-only spine pages so Chapter 1 is really Chapter 1
    const looksLikeCoverPage =
      wc < 15 &&
      (/\bcover\b/i.test(`${href} ${tocTitle} ${extracted.headingTitle}`) ||
        (spinePos === 0 && wc === 0 && extracted.imageCount <= 1));

    if ((wc < 15 && extracted.imageCount === 0) || looksLikeCoverPage) {
      continue;
    }

    chIdx += 1;
    totalWords += wc;
    chapters.push({
      index: chIdx,
      title: tocTitle || extracted.headingTitle || `Chapter ${chIdx}`,
      wordCount: wc,
      imageCount: extracted.imageCount,
      locator: href,
      startPage: null,
      endPage: null,
    });
  }

  return {
    title: pkg.title,
    author: pkg.author,
    description: pkg.description,
    format: "epub",
    totalChapters: chapters.length,
    totalWords,
    coverImage,
    coverPalette: chooseCoverPalette(pkg.title),
    chapters,
  };
}

export async function extractEpubChapter(input: {
  buffer: Buffer | Uint8Array;
  locator: string;
  chapterIndex: number;
  extractImages?: boolean;
}): Promise<ExtractedChapterContent> {
  const zip = await openValidatedEpubZip(input.buffer);
  const entry = findZipEntry(zip, input.locator);
  if (!entry) {
    throw new UploadError(`Chapter file missing in EPUB: ${input.locator}`);
  }
  const rawBytes = await entry.async("nodebuffer");
  const res = await extractXhtmlBlocks({
    xhtmlBytes: rawBytes,
    docHref: input.locator,
    zip,
    extractImages: input.extractImages ?? true,
    chapterIndex: input.chapterIndex,
  });
  return {
    headingTitle: res.headingTitle,
    blocks: res.blocks,
    assets: res.assets,
  };
}
