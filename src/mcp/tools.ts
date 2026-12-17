import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { getConfig } from "@/lib/config";
import { SarOakError } from "@/lib/errors";
import { BookService, getBookService } from "@/lib/services/books";

type ToolCtx = {
  http?: {
    authInfo?: {
      extra?: Record<string, unknown>;
    };
  };
};

function ownerEmailFromCtx(ctx: ToolCtx): string {
  const extraEmail = ctx.http?.authInfo?.extra?.email;
  if (typeof extraEmail === "string" && extraEmail.trim()) {
    return extraEmail.trim().toLowerCase();
  }
  const cfg = getConfig();
  if (cfg.devAuthBypass) {
    return cfg.devOwnerEmail;
  }
  throw new SarOakError("Authenticated owner email missing on MCP context.", 401, "unauthorized");
}

function okResult(payload: unknown) {
  return {
    content: [
      {
        type: "text" as const,
        text: JSON.stringify(payload),
      },
    ],
  };
}

function errResult(error: unknown) {
  const payload =
    error instanceof SarOakError
      ? { error: error.code, status: error.status, message: error.message }
      : {
          error: "internal_error",
          message: error instanceof Error ? error.message : String(error),
        };
  return {
    isError: true,
    content: [
      {
        type: "text" as const,
        text: JSON.stringify(payload),
      },
    ],
  };
}

function compactBookForMcp<
  T extends {
    description?: unknown;
    coverUrl?: unknown;
    coverLetter?: unknown;
    coverPalette?: unknown;
    copyPrompt?: unknown;
  },
>(book: T): Omit<T, "description" | "coverUrl" | "coverLetter" | "coverPalette" | "copyPrompt"> {
  const copy = { ...book };
  delete copy.description;
  delete copy.coverUrl;
  delete copy.coverLetter;
  delete copy.coverPalette;
  delete copy.copyPrompt;
  return copy;
}

const GlossaryKindSchema = z.enum(["concept", "person", "place", "other"]);

const ResolveNotesSchema = z
  .array(
    z.object({
      id: z.string().min(1),
      resolution_note: z.string().optional(),
    })
  )
  .optional();

function mapResolveNotes(
  items?: Array<{ id: string; resolution_note?: string }>
) {
  return items?.map((item) => ({
    id: item.id,
    resolutionNote: item.resolution_note,
  }));
}

export function registerSarOakTools(
  server: McpServer,
  resolveService: () => Promise<BookService> = () => getBookService()
): void {
  server.registerTool(
    "shelf_status",
    {
      title: "Bookshelf Status",
      description:
        "List books on the Sar Oak Sin shelf, reading progress, setup status, open reader comments count, next untranslated chapters, and storage quota.",
      inputSchema: z.object({
        status_filter: z
          .enum(["all", "inbox", "reading", "archived"])
          .default("all")
          .describe("Filter shelf books by status."),
      }),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
      },
    },
    async ({ status_filter }, ctx) => {
      try {
        const owner = ownerEmailFromCtx(ctx);
        const service = await resolveService();
        const data = await service.shelfStatus(owner, status_filter);
        return okResult({
          books: data.books.map(compactBookForMcp),
          quota: data.quota,
        });
      } catch (error) {
        return errResult(error);
      }
    }
  );

  server.registerTool(
    "start_book",
    {
      title: "Start & Setup Book",
      description:
        "Inspect status, digest the whole book ('digest' mode: full chapters, candidate terms, excerpts), or configure Burmese title, summary, style guide, starter glossary, and auto-skipped front/back matter ('configure' mode).",
      inputSchema: z.object({
        book_id: z.string().min(1),
        mode: z
          .enum(["status", "digest", "configure"])
          .optional()
          .describe(
            "Use 'digest' on a new book before translating, 'configure' to save blueprint & starter glossary (then pause for user review), or 'status' (default)."
          ),
        register: z.enum(["modern", "literary"]).optional(),
        title_my: z.string().optional(),
        book_summary_my: z.string().optional(),
        style_guide_my: z.string().optional(),
        setup_completed: z.boolean().optional(),
        starter_glossary: z
          .array(
            z.object({
              en: z.string().min(1),
              my: z.string().min(1),
              kind: GlossaryKindSchema.optional(),
              notes: z.string().optional(),
            })
          )
          .optional(),
        skip_chapters: z
          .array(
            z.object({
              chapter_index: z.number().int().min(1),
              reason: z.string().optional(),
            })
          )
          .optional(),
        resolve_notes: ResolveNotesSchema,
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
      },
    },
    async (
      {
        book_id,
        mode,
        register,
        title_my,
        book_summary_my,
        style_guide_my,
        setup_completed,
        starter_glossary,
        skip_chapters,
        resolve_notes,
      },
      ctx
    ) => {
      try {
        const owner = ownerEmailFromCtx(ctx);
        const service = await resolveService();
        const data = await service.startBook(owner, {
          bookId: book_id,
          mode,
          register,
          titleMy: title_my,
          bookSummaryMy: book_summary_my,
          styleGuideMy: style_guide_my,
          setupCompleted: setup_completed,
          starterGlossary: starter_glossary,
          skipChapters: skip_chapters?.map((c) => ({
            chapterIndex: c.chapter_index,
            reason: c.reason,
          })),
          resolveNotes: mapResolveNotes(resolve_notes),
        });
        return okResult({
          ...data,
          book: compactBookForMcp(data.book),
        });
      } catch (error) {
        return errResult(error);
      }
    }
  );

  server.registerTool(
    "get_chunk_packet",
    {
      title: "Get Chunk Packet",
      description:
        "Extract or fetch the next unverified source chunk (~1500 words) with [[IMG:N]] image markers, active glossary, candidate terms, open reader comments, chunk-1 book context, and an exclusive chapter lockToken. Echo lockToken as lock_token on subsequent calls for this chapter; stop immediately without retrying if chapter_locked (409) is returned.",
      inputSchema: z.object({
        book_id: z.string().min(1),
        chapter_index: z.number().int().min(1),
        chunk_index: z.number().int().min(1).optional(),
        chunk_word_target: z
          .number()
          .int()
          .min(400)
          .max(2200)
          .optional()
          .describe("Target words per chunk (default 1500; up to 2200 for fewer round-trips)."),
        lock_token: z
          .string()
          .min(1)
          .optional()
          .describe("Echo the lockToken returned by an earlier call in the same chapter translation run."),
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
      },
    },
    async ({ book_id, chapter_index, chunk_index, chunk_word_target, lock_token }, ctx) => {
      try {
        const owner = ownerEmailFromCtx(ctx);
        const service = await resolveService();
        const data = await service.getChunkPacket(owner, {
          bookId: book_id,
          chapterIndex: chapter_index,
          chunkIndex: chunk_index,
          chunkWordTarget: chunk_word_target,
          lockToken: lock_token,
        });
        return okResult(data);
      } catch (error) {
        return errResult(error);
      }
    }
  );

  server.registerTool(
    "save_and_verify_chunk",
    {
      title: "Save & Verify Burmese Chunk",
      description:
        "Save a translated Burmese chunk (with [[IMG:N]] auto-bound), run Burmese fluency QA, optionally resolve reader comments, finish the chapter in 1 step on the final chunk, or return the next chunk inline. Always pass lock_token from get_chunk_packet; never retry or set reopen: true if chapter_locked or chunk_already_verified (409) is returned.",
      inputSchema: z.object({
        book_id: z.string().min(1),
        chapter_index: z.number().int().min(1),
        chunk_index: z.number().int().min(1),
        burmese_md: z.string().min(1),
        lock_token: z
          .string()
          .min(1)
          .optional()
          .describe("Exclusive chapter lockToken returned by get_chunk_packet."),
        new_glossary_terms: z
          .array(
            z.object({
              en: z.string().min(1),
              my: z.string().min(1),
              kind: GlossaryKindSchema.optional(),
              notes: z.string().optional(),
            })
          )
          .optional(),
        resolve_notes: ResolveNotesSchema,
        reopen: z
          .boolean()
          .default(false)
          .describe("Set true only when intentionally revising a chunk in an already ready/read chapter."),
        include_next_packet: z
          .boolean()
          .default(true)
          .describe("When true and passedGate is true, returns the next unverified chunk packet inline."),
        finish: z
          .object({
            title_my: z.string().min(1),
            recap_my: z.string().min(1),
            takeaways_my: z.array(z.string().min(1)).length(3),
          })
          .optional()
          .describe(
            "Optional 1-step finish when saving the final chunk: automatically stitches and publishes the chapter if verification passes."
          ),
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
      },
    },
    async (
      {
        book_id,
        chapter_index,
        chunk_index,
        burmese_md,
        lock_token,
        new_glossary_terms,
        resolve_notes,
        reopen,
        include_next_packet,
        finish,
      },
      ctx
    ) => {
      try {
        const owner = ownerEmailFromCtx(ctx);
        const service = await resolveService();
        const data = await service.saveAndVerifyChunk(owner, {
          bookId: book_id,
          chapterIndex: chapter_index,
          chunkIndex: chunk_index,
          burmeseMd: burmese_md,
          lockToken: lock_token,
          newGlossaryTerms: new_glossary_terms,
          resolveNotes: mapResolveNotes(resolve_notes),
          reopen,
          includeNextPacket: include_next_packet,
          finish: finish
            ? {
                titleMy: finish.title_my,
                recapMy: finish.recap_my,
                takeawaysMy: finish.takeaways_my,
              }
            : undefined,
        });
        return okResult(data);
      } catch (error) {
        return errResult(error);
      }
    }
  );

  server.registerTool(
    "finish_chapter",
    {
      title: "Finish & Stitch Chapter",
      description:
        "Verify all chunks are verified, stitch them into a readable Burmese chapter with title_my, recap_my, and 3 takeaways_my, and return the clickable Web Reader URL.",
      inputSchema: z.object({
        book_id: z.string().min(1),
        chapter_index: z.number().int().min(1),
        title_my: z.string().min(1),
        recap_my: z.string().min(1),
        takeaways_my: z.array(z.string().min(1)).length(3),
        lock_token: z
          .string()
          .min(1)
          .optional()
          .describe("Exclusive chapter lockToken returned by get_chunk_packet / save_and_verify_chunk."),
        resolve_notes: ResolveNotesSchema,
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
      },
    },
    async (
      { book_id, chapter_index, title_my, recap_my, takeaways_my, lock_token, resolve_notes },
      ctx
    ) => {
      try {
        const owner = ownerEmailFromCtx(ctx);
        const service = await resolveService();
        const data = await service.finishChapter(owner, {
          bookId: book_id,
          chapterIndex: chapter_index,
          titleMy: title_my,
          recapMy: recap_my,
          takeawaysMy: takeaways_my,
          lockToken: lock_token,
          resolveNotes: mapResolveNotes(resolve_notes),
        });
        return okResult(data);
      } catch (error) {
        return errResult(error);
      }
    }
  );

  server.registerTool(
    "skip_chapter",
    {
      title: "Skip / Summarize Chapter",
      description:
        "Mark front/back matter or a skippable chapter as skipped (title_my, recap_my, and takeaways_my are optional and receive crisp defaults).",
      inputSchema: z.object({
        book_id: z.string().min(1),
        chapter_index: z.number().int().min(1),
        title_my: z.string().optional(),
        recap_my: z.string().optional(),
        takeaways_my: z.array(z.string().min(1)).optional(),
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
      },
    },
    async ({ book_id, chapter_index, title_my, recap_my, takeaways_my }, ctx) => {
      try {
        const owner = ownerEmailFromCtx(ctx);
        const service = await resolveService();
        const data = await service.skipChapter(owner, {
          bookId: book_id,
          chapterIndex: chapter_index,
          titleMy: title_my,
          recapMy: recap_my,
          takeawaysMy: takeaways_my,
        });
        return okResult(data);
      } catch (error) {
        return errResult(error);
      }
    }
  );

  server.registerTool(
    "manage_glossary",
    {
      title: "Manage Book Glossary & Style Notes",
      description:
        "List, upsert, or delete English-to-Burmese glossary terms (tagged concept/person/place/other), update style_guide_my, and mark reader highlight notes applied.",
      inputSchema: z.object({
        book_id: z.string().min(1),
        action: z.enum(["list", "upsert", "delete"]).default("list"),
        terms: z
          .array(
            z.object({
              en: z.string().min(1),
              my: z.string().optional(),
              kind: GlossaryKindSchema.optional(),
              notes: z.string().optional(),
            })
          )
          .optional(),
        style_guide_my: z.string().optional(),
        resolve_notes: ResolveNotesSchema,
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
      },
    },
    async ({ book_id, action, terms, style_guide_my, resolve_notes }, ctx) => {
      try {
        const owner = ownerEmailFromCtx(ctx);
        const service = await resolveService();
        const data = await service.manageGlossary(owner, {
          bookId: book_id,
          action,
          terms,
          styleGuideMy: style_guide_my,
          resolveNotes: mapResolveNotes(resolve_notes),
        });
        return okResult(data);
      } catch (error) {
        return errResult(error);
      }
    }
  );
}
