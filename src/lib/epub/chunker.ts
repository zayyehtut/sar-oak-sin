export const DEFAULT_CHUNK_WORD_TARGET = 1500;
export const MIN_CHUNK_WORD_TARGET = 400;
export const MAX_CHUNK_WORD_TARGET = 2200;

export const ASSET_FILENAME_RE = /^(ch_\d+_img_\d+\.(?:webp|png|jpe?g|gif))$/i;

const RELATIVE_ASSET_PATH_RE =
  /^(?:\.\.?\/)*(?:assets\/)?(ch_\d+_img_\d+\.(?:webp|png|jpe?g|gif))$/i;

const API_ASSET_PATH_RE =
  /^\/api\/assets\/([A-Za-z0-9_-]+)\/(ch_\d+_img_\d+\.(?:webp|png|jpe?g|gif))$/i;

const IMAGE_COMMENT_LINE_RE = /^[ \t]*<!--\s*IMAGE:[^\n]*-->[ \t]*(?:\r?\n)?/gm;

export interface PromptImageRef {
  index: number;
  token: string;
  filename: string;
  alt: string;
}

export function extractAssetFilename(
  rawUrl: string,
  expectedBookId?: string,
  allowedOrigin?: string
): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed || /[\s\\\0]/.test(trimmed)) {
    return null;
  }

  const noFragment = trimmed.split("#")[0]?.trim() ?? "";
  if (!noFragment) return null;

  const relMatch = RELATIVE_ASSET_PATH_RE.exec(noFragment);
  if (relMatch?.[1]) {
    return relMatch[1].toLowerCase();
  }

  const apiMatch = API_ASSET_PATH_RE.exec(noFragment);
  if (apiMatch?.[1] && apiMatch[2]) {
    if (expectedBookId && apiMatch[1] !== expectedBookId) {
      return null;
    }
    return apiMatch[2].toLowerCase();
  }

  if (/^https?:\/\//i.test(noFragment)) {
    try {
      const parsed = new URL(noFragment);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
        return null;
      }
      const isLocalOrigin =
        parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
      if (allowedOrigin && parsed.origin !== allowedOrigin && !isLocalOrigin) {
        return null;
      }
      if (!allowedOrigin && !isLocalOrigin) {
        return null;
      }
      const fullMatch = API_ASSET_PATH_RE.exec(parsed.pathname);
      if (fullMatch?.[1] && fullMatch[2]) {
        if (expectedBookId && fullMatch[1] !== expectedBookId) {
          return null;
        }
        return fullMatch[2].toLowerCase();
      }
    } catch {
      return null;
    }
  }

  return null;
}

export function chunkBlocks(
  blocks: string[],
  targetWords: number = DEFAULT_CHUNK_WORD_TARGET
): string[][] {
  const clampedTarget = Math.max(
    MIN_CHUNK_WORD_TARGET,
    Math.min(MAX_CHUNK_WORD_TARGET, Math.round(targetWords))
  );
  const chunks: string[][] = [];
  let current: string[] = [];
  let currentWords = 0;

  for (const block of blocks) {
    const trimmed = block.trim();
    if (!trimmed) continue;
    const words = trimmed.split(/\s+/).filter(Boolean).length;
    if (current.length > 0 && currentWords + words > clampedTarget) {
      chunks.push(current);
      current = [trimmed];
      currentWords = words;
    } else {
      current.push(trimmed);
      currentWords += words;
    }
  }

  if (current.length > 0) {
    chunks.push(current);
  }
  return chunks.length > 0 ? chunks : [[]];
}

export function prepareSourceChunkForLlm(sourceMd: string): {
  promptMd: string;
  images: PromptImageRef[];
} {
  const images: PromptImageRef[] = [];
  const imgWithCommentRe =
    /!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)(?:[ \t]*\r?\n[ \t]*<!--\s*IMAGE:[^\n]*-->)?/g;

  let promptMd = sourceMd.replace(
    imgWithCommentRe,
    (full, rawAlt: string, rawUrl: string) => {
      const filename = extractAssetFilename(rawUrl);
      if (!filename) {
        return full;
      }
      const index = images.length + 1;
      const alt = rawAlt.replace(/\s+/g, " ").trim();
      const genericAlt =
        !alt || /^(?:illustration|figure|image|diagram)$/i.test(alt);
      const token = genericAlt ? `[[IMG:${index}]]` : `[[IMG:${index} | ${alt}]]`;
      images.push({ index, token, filename, alt });
      return token;
    }
  );

  promptMd = promptMd
    .replace(IMAGE_COMMENT_LINE_RE, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return { promptMd, images };
}

export function rebindChunkImages(burmeseMd: string, sourceMd: string): string {
  const { images } = prepareSourceChunkForLlm(sourceMd);
  const byIndex = new Map<number, PromptImageRef>();
  for (const img of images) {
    byIndex.set(img.index, img);
  }

  let out = burmeseMd.replace(IMAGE_COMMENT_LINE_RE, "");

  // Rebind simplified [[IMG:N]] / [[IMG:N | Burmese caption]] tokens back to canonical assets/ch_XX_img_YY.webp
  out = out.replace(
    /\[\[\s*IMG\s*:\s*(\d+)(?:\s*\|\s*([^\]]*))?\s*\]\]/gi,
    (_m, numRaw: string, captionRaw?: string) => {
      const idx = Number.parseInt(numRaw, 10);
      const ref = byIndex.get(idx);
      if (!ref) return "";
      const caption =
        captionRaw?.replace(/\s+/g, " ").trim() ||
        (ref.alt && !/^(?:illustration|figure|image|diagram)$/i.test(ref.alt)
          ? ref.alt
          : "သရုပ်ဖော်ပုံ");
      return `![${caption}](assets/${ref.filename})`;
    }
  );

  // Normalize any direct asset link variants (./assets/..., /assets/..., ../assets/..., /api/assets/{bookId}/..., bare ch_...)
  out = out.replace(
    /!\[([^\]]*)\]\(([^)\s]+)(\s+"[^"]*")?\)/g,
    (full, alt: string, rawUrl: string, rawTitle?: string) => {
      const filename = extractAssetFilename(rawUrl);
      if (!filename) {
        return full;
      }
      return `![${alt}](assets/${filename}${rawTitle ?? ""})`;
    }
  );

  return out.replace(/\n{3,}/g, "\n\n");
}

export function rewriteAssetLinks(
  markdown: string,
  bookId: string,
  allowedOrigin?: string
): string {
  const cleaned = markdown.replace(IMAGE_COMMENT_LINE_RE, "");
  return cleaned
    .replace(
      /!\[([^\]]*)\]\(([^)\s]+)(\s+"[^"]*")?\)/g,
      (full, alt: string, rawUrl: string, rawTitle?: string) => {
        const filename = extractAssetFilename(rawUrl, bookId, allowedOrigin);
        if (!filename) {
          return full;
        }
        return `![${alt}](/api/assets/${bookId}/${filename}${rawTitle ?? ""})`;
      }
    )
    .replace(/\n{3,}/g, "\n\n");
}
