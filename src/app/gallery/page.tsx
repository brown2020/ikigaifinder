import type { Metadata } from "next";
import Link from "next/link";
import IkigaiCard from "@/components/ikigai/IkigaiCard";
import GalleryTile from "@/components/share/GalleryTile";
import { ButtonLink } from "@/components/ui/Button";
import { Eyebrow } from "@/components/ui/Eyebrow";
import { galleryPage } from "@/lib/gallery";
import { cn } from "@/utils/cn";

export const metadata: Metadata = {
  title: "Ikigai gallery",
  description: "Explore personal ikigai cards shared by the community and find inspiration for your own.",
  alternates: { canonical: "/gallery" },
};

const examples = [
  { name: "Mina", scene: "coast", statement: "My ikigai is to help children discover the ocean through stories and tide pool walks." },
  { name: "Alex", scene: "valley", statement: "My ikigai is to turn empty lots into gardens where neighbors grow food together." },
  { name: "Sam", scene: "peaks", statement: "My ikigai is to design hiking trails that people of all abilities can explore." },
];

type Props = { searchParams: Promise<{ view?: string; after?: string }> };

export default async function GalleryPage({ searchParams }: Props) {
  const { view, after } = await searchParams;
  const page = view === "examples" ? null : await galleryPage("featured", after).catch(() => null);
  const showExamples = !page || (!view && !after && !page.cards.length && !page.next);

  return (
    <section className="mx-auto w-full max-w-6xl px-5 py-12 sm:px-8 sm:py-16">
      <header className="text-center">
        <Eyebrow>Ikigai gallery</Eyebrow>
        <h1 className="mt-3 font-display text-4xl font-semibold tracking-tight sm:text-5xl">What gives life meaning?</h1>
        <p className="mt-4 text-muted-foreground">
          {showExamples ? "Fictional examples to help you imagine your own ikigai." : "Personal cards shared by their creators and selected by our team."}
        </p>
        <nav aria-label="Gallery" className="mt-7 inline-flex rounded-full bg-muted p-1">
          {(["Community", "Examples"] as const).map((label) => {
            const active = showExamples === (label === "Examples");
            return (
              <Link key={label} href={`/gallery?view=${label.toLowerCase()}`} aria-current={active ? "page" : undefined}
                className={cn("rounded-full px-5 py-2.5 text-sm font-medium", active ? "bg-card shadow-sm" : "text-muted-foreground hover:text-foreground")}>
                {label}
              </Link>
            );
          })}
        </nav>
      </header>
      {!page && view !== "examples" && (
        <p role="status" className="mt-6 text-center text-sm text-muted-foreground">
          Community cards couldn’t load. <Link href="/gallery?view=community" prefetch={false} className="underline">Try again</Link>
        </p>
      )}
      <div className="mt-9 grid gap-7 sm:grid-cols-2 lg:grid-cols-3">
        {showExamples ? examples.map(({ name, scene, statement }) => (
          <figure key={name}>
            <IkigaiCard id={`example-${scene}`} name={name} imageUrl={`/assets/future-${scene}.webp`} statement={statement} />
            <figcaption className="mt-3 text-center text-sm text-muted-foreground">Illustrative example</figcaption>
          </figure>
        )) : page.cards.map((card) => <GalleryTile key={card.version} card={card} />)}
      </div>
      {!showExamples && !page.cards.length && (
        <p className="rounded-2xl border border-border bg-card p-8 text-center text-muted-foreground">
          No featured cards here yet. <Link className="text-primary underline" href="/gallery?view=examples">Browse examples</Link>
        </p>
      )}
      <div className="mt-10 flex flex-wrap justify-center gap-3">
        {after && <ButtonLink variant="neutral" href="/gallery?view=community">Newest cards</ButtonLink>}
        {page?.next && <ButtonLink variant="neutral" href={`/gallery?view=community&after=${page.next}`}>Next cards</ButtonLink>}
        <ButtonLink href="/ikigai-finder/quick">Find my ikigai</ButtonLink>
      </div>
    </section>
  );
}
