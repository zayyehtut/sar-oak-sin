import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import rehypeStringify from "rehype-stringify";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import { unified } from "unified";

import { extractAssetFilename } from "@/lib/epub/chunker";
import { getConfig } from "@/lib/config";

type SanitizeSchema = NonNullable<Parameters<typeof rehypeSanitize>[0]>;
type HastRoot = Parameters<ReturnType<typeof rehypeSanitize>>[0];

interface HastElement {
  type: "element";
  tagName: string;
  properties?: Record<string, unknown>;
  children: Array<HastElement | { type: string }>;
}

interface HastParent {
  children: Array<HastElement | { type: string }>;
}

export const SAFE_ASSET_URL_RE =
  /^\/api\/assets\/[A-Za-z0-9_-]+\/ch_\d+_img_\d+\.(?:webp|png|jpe?g|gif)$/i;

const SANITIZE_SCHEMA: SanitizeSchema = {
  ...defaultSchema,
  allowComments: false,
  allowDoctypes: false,
  tagNames: [
    "p",
    "br",
    "h1",
    "h2",
    "h3",
    "h4",
    "h5",
    "h6",
    "ul",
    "ol",
    "li",
    "blockquote",
    "strong",
    "em",
    "del",
    "code",
    "pre",
    "a",
    "img",
    "hr",
    "table",
    "thead",
    "tbody",
    "tr",
    "th",
    "td",
  ],
  attributes: {
    a: ["href", "title", "rel", "target"],
    img: [
      ["src", SAFE_ASSET_URL_RE],
      ["dataAssetSrc", SAFE_ASSET_URL_RE],
      "alt",
      "title",
      ["loading", "lazy"],
      ["decoding", "async"],
    ],
    code: ["className"],
  },
  protocols: {
    href: ["http", "https", "mailto"],
    src: [],
  },
};

function visitElements(
  node: HastParent,
  visitor: (el: HastElement, parent: HastParent, index: number) => void
): void {
  if (!Array.isArray(node.children)) return;
  for (let i = node.children.length - 1; i >= 0; i -= 1) {
    const child = node.children[i];
    if (child && child.type === "element") {
      const el = child as HastElement;
      visitElements(el, visitor);
      visitor(el, node, i);
    }
  }
}

function rehypeSarOakAssets(bookId?: string) {
  let allowedOrigin: string | undefined;
  try {
    allowedOrigin = new URL(getConfig().publicBaseUrl).origin;
  } catch {
    allowedOrigin = undefined;
  }

  return (tree: HastRoot) => {
    visitElements(tree as unknown as HastParent, (el, parent, index) => {
      if (el.tagName === "a") {
        const href = typeof el.properties?.href === "string" ? el.properties.href : "";
        el.properties = {
          ...(el.properties ?? {}),
          rel: "noopener noreferrer",
        };
        if (/^https?:\/\//i.test(href)) {
          el.properties.target = "_blank";
        }
        return;
      }

      if (el.tagName === "img") {
        const rawSrc =
          typeof el.properties?.src === "string" ? el.properties.src.trim() : "";
        let resolvedSrc = rawSrc;
        if (bookId) {
          const fname = extractAssetFilename(rawSrc, bookId, allowedOrigin);
          if (!fname) {
            parent.children.splice(index, 1);
            return;
          }
          resolvedSrc = `/api/assets/${bookId}/${fname}`;
        }
        if (!SAFE_ASSET_URL_RE.test(resolvedSrc)) {
          // Remove any external or unverified image from the AST before sanitization
          parent.children.splice(index, 1);
          return;
        }
        const alt = typeof el.properties?.alt === "string" ? el.properties.alt : "";
        const title =
          typeof el.properties?.title === "string" ? el.properties.title : undefined;

        el.properties = {
          src: resolvedSrc,
          dataAssetSrc: resolvedSrc,
          alt,
          ...(title ? { title } : {}),
          loading: "lazy",
          decoding: "async",
        };
      }
    });
  };
}

export async function renderSafeMarkdown(
  markdownText: string,
  bookId?: string
): Promise<string> {
  const file = await unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkRehype, { allowDangerousHtml: false })
    .use(rehypeSarOakAssets, bookId)
    .use(rehypeSanitize, SANITIZE_SCHEMA)
    .use(rehypeStringify)
    .process(markdownText);

  return String(file);
}
