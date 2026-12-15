import { redirect } from "next/navigation";
import { BookshelfGrid } from "@/components/BookshelfGrid";
import { getOwnerSession } from "@/lib/auth/server";
import { getBookService } from "@/lib/services/books";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const session = await getOwnerSession();
  if (!session) {
    redirect("/auth/sign-in");
  }

  const service = await getBookService();
  const { books, quota } = await service.shelfStatus(session.email, "all");

  return (
    <BookshelfGrid
      initialBooks={books}
      initialQuota={quota}
      ownerEmail={session.email}
    />
  );
}
