import { notFound, redirect } from "next/navigation";
import { BookDetailClient } from "@/components/BookDetailClient";
import { getAuthResult } from "@/lib/auth/server";
import { getConfig } from "@/lib/config";
import { NotFoundError } from "@/lib/errors";
import { getBookService } from "@/lib/services/books";

export const dynamic = "force-dynamic";

type PageProps = { params: Promise<{ bookId: string }> };

export default async function BookDetailPage({ params }: PageProps) {
  const { bookId } = await params;
  const auth = await getAuthResult();
  if (auth.status === "not_invited") {
    redirect("/auth/sign-in?unauthorized=1");
  }
  if (auth.status === "unauthenticated") {
    redirect(`/auth/sign-in?next=${encodeURIComponent(`/book/${bookId}`)}`);
  }
  const session = auth.session;

  const cfg = getConfig();
  const service = await getBookService({ cfg });

  let detail;
  try {
    detail = await service.getBookDetail(session.email, bookId);
  } catch (error) {
    if (error instanceof NotFoundError) {
      notFound();
    }
    throw error;
  }

  return (
    <BookDetailClient
      initialBook={detail.book}
      initialChapters={detail.chapters}
      initialGlossary={detail.glossary}
      initialReaderNotes={detail.readerNotes}
      connectorName={cfg.mcpConnectorName}
    />
  );
}
