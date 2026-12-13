import type { Metadata } from "next";
import { Suspense } from "react";
import { Images, Loader2, Mail, RefreshCw, Users } from "lucide-react";
import { redirect } from "next/navigation";
import { ButtonLink } from "@/components/ui/Button";
import { Eyebrow } from "@/components/ui/Eyebrow";
import { adminSession } from "@/lib/auth/admin";
import { cardRenderPlan } from "@/lib/cardRenders";
import { adminGalleryPage } from "@/lib/gallery";
import type { GalleryFilter } from "@/types";
import { AdminGate, AdminTabLabel, CurationCard, GalleryOptions, RefreshCards } from "./_components/admin-page";
import { EmailComposer } from "./_components/AdminEmail";
import UserDirectory from "./_components/UserDirectory";
import RenderCards from "./_components/RenderCards";
import { cardFormats } from "./cardFormats";

export const metadata: Metadata = { title: "Admin", robots: { index: false, follow: false } };
export const maxDuration = 300;

const tabs = [
  { id: "users", label: "Users", title: "User directory", icon: Users },
  { id: "email", label: "Email", title: "Compose email", icon: Mail },
  { id: "gallery", label: "Gallery curation", title: "Gallery curation", icon: Images },
  { id: "render", label: "Re-render cards", title: "Re-render cards", icon: RefreshCw },
] as const;
const filters = [
  ["published", "All published"], ["candidates", "Not in gallery"], ["featured", "In gallery"],
  ["unpublished", "Unpublished"], ["all", "All saved cards"],
] as const satisfies ReadonlyArray<readonly [GalleryFilter, string]>;

type Params = { view?: string; filter?: string; format?: string; qualified?: string; page?: string };
type Props = { searchParams: Promise<Params> };

export default async function AdminPage({ searchParams }: Props) {
  const uid = await adminSession();
  if (!uid) redirect("/");
  const params = await searchParams;
  const view = ["pending", "featured", "submitted"].includes(params.view ?? "") ? "gallery" : params.view;
  const active = tabs.find(({ id }) => id === view) ?? tabs[0];
  return (
    <AdminGate uid={uid}>
      <section className="mx-auto w-full max-w-6xl px-5 py-10 sm:px-8">
        <Eyebrow>Admin</Eyebrow>
        <h1 className="mt-3 font-display text-4xl font-semibold">{active.title}</h1>
        <nav aria-label="Admin" className="my-7 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
          {tabs.map(({ id, label, icon: Icon }) => (
            <ButtonLink key={id} size="sm" prefetch={false} href={`/admin?view=${id}`}
              className="h-auto min-h-11 px-2 py-2 text-center whitespace-normal sm:px-4"
              aria-current={active.id === id ? "page" : undefined} variant={active.id === id ? "primary" : "neutral"}>
              <Icon className="size-4 shrink-0" aria-hidden="true" />
              <AdminTabLabel label={label} />
            </ButtonLink>
          ))}
        </nav>
        {active.id === "users" && <UserDirectory />}
        {active.id === "email" && <EmailComposer />}
        {active.id === "gallery" && <Queue {...params} />}
        {active.id === "render" && (
          <Suspense fallback={<p role="status" className="flex items-center gap-2"><Loader2 className="size-5 animate-spin" aria-hidden="true" />Checking card formats…</p>}>
            <RenderPlan />
          </Suspense>
        )}
      </section>
    </AdminGate>
  );
}

async function RenderPlan() {
  const plan = await cardRenderPlan().catch(() => null);
  if (!plan) return <p role="alert">Couldn’t load saved cards. <RefreshCards /></p>;
  if (!plan.pending.length && !plan.current) return <p>No saved cards yet.</p>;
  return <RenderCards cards={plan.pending} current={plan.current} />;
}

function emptyMessage(filter: GalleryFilter, qualified: boolean, published: number) {
  if (qualified) return "No cards match. Turn off the name, statement and background filter to see more.";
  if (filter === "featured") return "No featured cards yet. Choose one from All published.";
  if (filter === "candidates" && published) return "Every published card is already in the gallery.";
  if (filter === "unpublished") return "No unpublished cards.";
  if (filter === "all") return "No saved cards yet.";
  return "No published cards yet.";
}

async function Queue(params: Params) {
  const fallback = params.view === "pending" ? "candidates" : params.view === "featured" ? "featured" : "published";
  const filter = filters.find(([id]) => id === params.filter)?.[0] ?? fallback;
  const format = params.format === "current" || params.format === "legacy" ? params.format : "all";
  const qualified = params.qualified === "1";
  const requestedPage = Math.max(1, Math.floor(Number(params.page)) || 1);
  const result = await adminGalleryPage(filter, qualified, requestedPage, format).catch((error: unknown) => {
    console.error("Gallery curation read failed:", error instanceof Error ? error.name : "unknown");
    return null;
  });
  if (!result) return (
    <p role="alert">Couldn’t load saved cards. <RefreshCards /></p>
  );
  const { cards, matching, page, pages, published, featured, total } = result;
  const counts = { published, candidates: published - featured, featured, unpublished: total - published, all: total };
  function galleryHref(changes: { filter?: GalleryFilter; format?: string; qualified?: boolean; page?: number }) {
    const next = { filter, format, qualified, ...changes };
    const query = new URLSearchParams({ view: "gallery", filter: next.filter });
    if (next.format !== "all") query.set("format", next.format);
    if (next.qualified) query.set("qualified", "1");
    if (next.page && next.page > 1) query.set("page", String(next.page));
    return `/admin?${query}`;
  }
  return (
    <>
      <p className="mb-5 text-muted-foreground">
        Only published cards can be featured. Re-rendering updates the layout without changing publication or gallery status.
      </p>
      <div className="space-y-4 rounded-2xl border border-border bg-card p-4">
        <nav aria-label="Filter cards" className="flex flex-wrap gap-2">
          {filters.map(([id, label]) => (
            <ButtonLink key={id} size="sm" prefetch={false} href={galleryHref({ filter: id })} scroll={false}
              aria-current={filter === id ? "page" : undefined} variant={filter === id ? "primary" : "neutral"}>
              {label} ({counts[id]})
            </ButtonLink>
          ))}
        </nav>
        <nav aria-label="Card format" className="flex flex-wrap items-center gap-2">
          <span className="mr-1 text-sm font-medium">Card format</span>
          {Object.entries(cardFormats).map(([id, label]) => (
            <ButtonLink key={id} size="sm" prefetch={false} href={galleryHref({ format: id })} scroll={false}
              aria-current={format === id ? "page" : undefined} variant={format === id ? "primary" : "neutral"}>
              <AdminTabLabel label={label} />
            </ButtonLink>
          ))}
        </nav>
        <GalleryOptions qualified={qualified} href={galleryHref({ qualified: !qualified })} />
      </div>
      <div className="my-5 flex flex-wrap items-center justify-between gap-3 text-sm">
        <p role="status">{matching} matching · {cards.length} shown · Newest cards first</p>
        <ButtonLink href="/gallery" variant="ghost" size="sm" prefetch={false}>View public gallery</ButtonLink>
      </div>
      {!cards.length && (
        <p className="rounded-xl border border-border bg-card p-6">
          {format === "all" ? emptyMessage(filter, qualified, published) : "No cards match these filters. Choose All formats or change the other filters."}
        </p>
      )}
      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map((card) => <CurationCard key={`${card.revision}:${card.version}`} card={card} />)}
      </div>
      {pages > 1 && (
        <nav aria-label="Gallery curation pages" className="mt-6 flex flex-wrap items-center justify-center gap-4">
          {page > 1 && <ButtonLink prefetch={false} href={galleryHref({ page: page - 1 })} variant="neutral">Previous</ButtonLink>}
          <span>Page {page} of {pages}</span>
          {page < pages && <ButtonLink prefetch={false} href={galleryHref({ page: page + 1 })} variant="neutral">Next</ButtonLink>}
        </nav>
      )}
    </>
  );
}
