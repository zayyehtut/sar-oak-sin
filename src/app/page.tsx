import { redirect } from "next/navigation";
import { BookshelfGrid } from "@/components/BookshelfGrid";
import { getAuthResult } from "@/lib/auth/server";
import { getConfig } from "@/lib/config";
import { getBookService } from "@/lib/services/books";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const auth = await getAuthResult();
  if (auth.status === "not_invited") {
    redirect("/auth/sign-in?unauthorized=1");
  }
  if (auth.status === "unauthenticated") {
    redirect("/auth/sign-in");
  }

  const session = auth.session;
  const cfg = getConfig();
  const service = await getBookService({ cfg });
  const { books, quota } = await service.shelfStatus(session.email, "all");

  return (
    <BookshelfGrid
      initialBooks={books}
      initialQuota={quota}
      ownerEmail={session.email}
      isAdmin={session.isAdmin}
      mcpUrl={cfg.mcpResourceUrl}
    />
  );
}

