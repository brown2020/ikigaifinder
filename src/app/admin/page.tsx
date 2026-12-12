import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ButtonLink } from "@/components/ui/Button";
import { Eyebrow } from "@/components/ui/Eyebrow";
import GalleryTile from "@/components/share/GalleryTile";
import { adminSession } from "@/lib/auth/admin";
import { galleryPage } from "@/lib/gallery";
import { AdminGate, ReviewButton } from "./_components/admin-page";
import UserDirectory from "./_components/UserDirectory";

export const metadata: Metadata = { title: "Admin", robots: { index: false, follow: false } };

const tabs = [
  ["users", "Users"], ["pending", "For review"], ["featured", "In gallery"], ["submitted", "All submissions"],
] as const;

type Props = { searchParams: Promise<{ view?: string; after?: string; qualified?: string }> };

export default async function AdminPage({ searchParams }: Props) {
  const uid = await adminSession();
  if (!uid) redirect("/");
  const { view, after, qualified } = await searchParams;
  const active = view === "gallery" ? "pending" : tabs.find(([id]) => id === view)?.[0] ?? "users";
  return (
    <AdminGate uid={uid}>
      <section className="mx-auto w-full max-w-6xl px-5 py-10 sm:px-8">
        <Eyebrow>Admin</Eyebrow>
        <h1 className="mt-3 font-display text-4xl font-semibold">
          {active === "users" ? "User directory" : "Gallery curation"}
        </h1>
        <nav aria-label="Admin" className="my-7 flex flex-wrap gap-2">
          {tabs.map(([id, label]) => (
            <ButtonLink key={id} size="sm" prefetch={false} href={`/admin?view=${id}`}
              aria-current={active === id ? "page" : undefined} variant={active === id ? "primary" : "neutral"}>
              {label}
            </ButtonLink>
          ))}
        </nav>
        {active === "users" ? <UserDirectory /> : <Queue view={active} after={after} qualified={qualified === "1"} />}
      </section>
    </AdminGate>
  );
}

async function Queue({ view, after, qualified }: { view: "pending" | "featured" | "submitted"; after?: string; qualified: boolean }) {
  const { cards, next } = await galleryPage(view, after, qualified);
  const base = `/admin?view=${view}`;
  const href = qualified ? `${base}&qualified=1` : base;
  return (
    <>
      <p className="mb-3 text-muted-foreground">Only submitted cards appear here. Removing a card keeps its owner’s public page live.</p>
      <ButtonLink className="mb-5" variant="neutral" size="sm" prefetch={false} href={qualified ? base : `${base}&qualified=1`}>
        {qualified ? "Show all cards" : "Only named cards with custom backgrounds"}
      </ButtonLink>
      {!cards.length && <p className="rounded-xl border border-border bg-card p-6">No matching cards on this page.</p>}
      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map((card) => (
          <article key={card.version} className="flex flex-col rounded-2xl border border-border bg-card p-4">
            <GalleryTile card={card} />
            <p className="my-4 grow text-sm wrap-anywhere">{card.statement}</p>
            <ReviewButton uid={card.uid} version={card.version} featured={card.featured} />
          </article>
        ))}
      </div>
      <div className="mt-6 flex flex-wrap gap-3">
        {after && <ButtonLink href={href} variant="neutral">Newest</ButtonLink>}
        {next && <ButtonLink href={`${href}&after=${next}`} variant="neutral">Next cards</ButtonLink>}
        <ButtonLink href="/gallery" variant="ghost">View gallery</ButtonLink>
      </div>
    </>
  );
}
