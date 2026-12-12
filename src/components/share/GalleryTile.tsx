import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import type { GalleryCard } from "@/types";

export default function GalleryTile({ card }: { card: GalleryCard }) {
  return (
    <Link href={`/ikigai/${card.uid}`} prefetch={false} className="group block rounded-2xl focus-visible:ring-2 focus-visible:ring-ring">
      <Image
        src={card.image}
        unoptimized
        alt={card.statement}
        width={1080}
        height={1080}
        className="aspect-square w-full rounded-2xl bg-muted object-cover shadow-sm"
      />
      <span className="mt-3 flex items-center justify-between gap-3 px-1 font-medium group-hover:text-primary">
        <span className="truncate">{card.name || "View ikigai"}</span>
        <ArrowUpRight aria-hidden="true" className="size-4 shrink-0" />
      </span>
    </Link>
  );
}
