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
        text: JSON.stringify(payload, null, 2),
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
        text: JSON.stringify(payload, null, 2),
      },
    ],
  };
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
        "List books on the Sar Oak Sin shelf, reading progress, next untranslated chapters, and storage quota.",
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
        return okResult(data);
      } catch (error) {
        return errResult(error);
      }
    }
  );

  server.registerTool(
    "start_book",
    {
      title: "Start Book",
      description:
        "Lock the Burmese register ('modern' or 'literary'), optionally set title_my, move book from inbox to reading, and return the full chapter map.",
      inputSchema: z.object({
        book_id: z.string().min(1),
        register: z.enum(["modern", "literary"]).default("modern"),
        title_my: z.string().optional(),
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
      },
    },
    async ({ book_id, register, title_my }, ctx) => {
      try {
        const owner = ownerEmailFromCtx(ctx);
        const service = await resolveService();
        const data = await service.startBook(owner, {
          bookId: book_id,
          register,
          titleMy: title_my,
        });
        return okResult(data);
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
        "Extract or fetch the next unverified source chunk for a chapter along with active glossary terms, verified-only previous context tail, and diagram instructions.",
      inputSchema: z.object({
        book_id: z.string().min(1),
        chapter_index: z.number().int().min(1),
        chunk_index: z.number().int().min(1).optional(),
        chunk_word_target: z
          .number()
          .int()
          .min(400)
          .max(1600)
          .optional()
          .describe("Target words per chunk (default 1000; up to 1500 for fewer round-trips)."),
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
      },
    },
    async ({ book_id, chapter_index, chunk_index, chunk_word_target }, ctx) => {
      try {
        const owner = ownerEmailFromCtx(ctx);
        const service = await resolveService();
        const data = await service.getChunkPacket(owner, {
          bookId: book_id,
          chapterIndex: chapter_index,
          chunkIndex: chunk_index,
          chunkWordTarget: chunk_word_target,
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
        "Save a translated Burmese chunk, run the deterministic Burmese fluency & completeness gate, optionally reopen a finished chapter to polish it, and return the next chunk packet inline.",
      inputSchema: z.object({
        book_id: z.string().min(1),
        chapter_index: z.number().int().min(1),
        chunk_index: z.number().int().min(1),
        burmese_md: z.string().min(1),
        new_glossary_terms: z
          .array(
            z.object({
              en: z.string().min(1),
              my: z.string().min(1),
              notes: z.string().optional(),
            })
          )
          .optional(),
        reopen: z
          .boolean()
          .default(false)
          .describe("Set true to polish or revise a chunk in an already ready/read chapter."),
        include_next_packet: z
          .boolean()
          .default(true)
          .describe("When true and passed_gate is true, returns the next unverified chunk packet inline."),
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
      },
    },
    async (
      {
        book_id,
        chapter_index,
        chunk_index,
        burmese_md,
        new_glossary_terms,
        reopen,
        include_next_packet,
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
          newGlossaryTerms: new_glossary_terms,
          reopen,
          includeNextPacket: include_next_packet,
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
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
      },
    },
    async ({ book_id, chapter_index, title_my, recap_my, takeaways_my }, ctx) => {
      try {
        const owner = ownerEmailFromCtx(ctx);
        const service = await resolveService();
        const data = await service.finishChapter(owner, {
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
    "skip_chapter",
    {
      title: "Skip / Summarize Chapter",
      description:
        "Mark a preface or skippable chapter as skipped with a Burmese title, recap, and 3 concise takeaways.",
      inputSchema: z.object({
        book_id: z.string().min(1),
        chapter_index: z.number().int().min(1),
        title_my: z.string().min(1),
        recap_my: z.string().min(1),
        takeaways_my: z.array(z.string().min(1)).length(3),
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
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
      title: "Manage Book Glossary",
      description:
        "List, upsert, or delete locked English-to-Burmese glossary terms for consistent translation.",
      inputSchema: z.object({
        book_id: z.string().min(1),
        action: z.enum(["list", "upsert", "delete"]).default("list"),
        terms: z
          .array(
            z.object({
              en: z.string().min(1),
              my: z.string().optional(),
              notes: z.string().optional(),
            })
          )
          .optional(),
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
      },
    },
    async ({ book_id, action, terms }, ctx) => {
      try {
        const owner = ownerEmailFromCtx(ctx);
        const service = await resolveService();
        const data = await service.manageGlossary(owner, {
          bookId: book_id,
          action,
          terms,
        });
        return okResult(data);
      } catch (error) {
        return errResult(error);
      }
    }
  );
}
