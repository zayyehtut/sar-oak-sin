export const DEFAULT_CHUNK_WORD_TARGET = 1000;
export const MIN_CHUNK_WORD_TARGET = 400;
export const MAX_CHUNK_WORD_TARGET = 1600;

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

export function rewriteAssetLinks(markdown: string, bookId: string): string {
  // Rewrite both ./assets/ch_01_img_01.webp and assets/ch_01_img_01.webp cleanly,
  // avoiding double rewriting when /api/assets/{bookId}/ is already present.
  return markdown.replace(
    /(!\[[^\]]*\]\()(?:\.\/)?assets\/(ch_\d+_img_\d+\.(?:png|webp))(\))/gi,
    `$1/api/assets/${bookId}/$2$3`
  );
}
