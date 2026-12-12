import Image from "next/image";
import { Qualities } from "@/components/share/PurposePortrait";
import SocialPortrait from "@/components/share/SocialPortrait";
import { Eyebrow } from "@/components/ui/Eyebrow";
import { displayStatement, isSameStatement } from "@/utils/ikigaiList";
import { hasCurrentReport } from "@/utils/journey";
import { landscapes } from "@/utils/portraits";
import type { Ikigai } from "@/types";

export default function MyPurpose({ ikigai }: { ikigai: Ikigai }) {
  const selected = ikigai.ikigaiSelected;
  if (!selected) return null;
  const index = Math.max(0, ikigai.ikigaiOptions.findIndex((idea) => isSameStatement(idea, selected))) % landscapes.length;
  const report = hasCurrentReport(ikigai) ? ikigai.ikigaiReport : null;
  const gift = report?.circles.find(({ circle }) => circle === "skill")?.insight || report?.summary;
  const portrait = {
    title: selected.future?.title || "My ikigai",
    qualities: selected.future?.qualities ?? [],
    statement: displayStatement(selected.ikigai),
  };

  return (
    <article className="min-w-0 overflow-hidden rounded-3xl border border-border bg-card text-center wrap-anywhere shadow-sm motion-safe:animate-rise">
      <Image
        src={`/assets/future-${landscapes[index]}.webp`}
        width={900}
        height={270}
        alt=""
        unoptimized
        className="max-h-48 w-full object-cover"
      />
      <div className="px-5 py-6 sm:px-9 sm:py-8">
        <h1 className="text-balance font-display text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">
          {portrait.title}
        </h1>
        <Qualities words={portrait.qualities} index={index} />
        <Eyebrow className="mt-6">My purpose</Eyebrow>
        <p className="mt-2 text-balance font-display text-xl leading-snug sm:text-2xl">{portrait.statement}</p>
        {gift && (
          <div className="mt-5 border-t border-border pt-5 motion-safe:animate-fade-in">
            <Eyebrow>My gift</Eyebrow>
            <p className="mt-2 text-pretty leading-relaxed text-muted-foreground">{gift}</p>
          </div>
        )}
        <div className="mt-6">
          <SocialPortrait kind="purpose" portraits={[portrait]} landscapeIndex={index} />
        </div>
      </div>
    </article>
  );
}
