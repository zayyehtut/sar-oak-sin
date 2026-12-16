import { redirect } from "next/navigation";
import { BookshelfGrid } from "@/components/BookshelfGrid";
import { getOwnerSession } from "@/lib/auth/server";
import { getConfig } from "@/lib/config";
import { getBookService } from "@/lib/services/books";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const session = await getOwnerSession();
  if (!session) {
    redirect("/auth/sign-in");
  }

  const cfg = getConfig();
  const service = await getBookService({ cfg });
  const { books, quota } = await service.shelfStatus(session.email, "all");

  return (
    <BookshelfGrid
      initialBooks={books}
      initialQuota={quota}
      ownerEmail={session.email}
      mcpUrl={cfg.mcpResourceUrl}
    />
  );
}
