import Image from "next/image";
import { HandHeart, Heart, Sprout, Sun } from "lucide-react";
import { IKIGAI_CIRCLES, type CircleId } from "@/constants/ikigai";
import { cn } from "@/utils/cn";

const petals = {
  love: { image: "left-1/2 top-[31%]", label: "left-1/2 top-[18%]", icon: Heart },
  skill: { image: "left-[31%] top-1/2", label: "left-[18%] top-1/2", icon: Sun },
  world: { image: "left-[69%] top-1/2", label: "left-[82%] top-1/2", icon: HandHeart },
  paid: { image: "left-1/2 top-[69%]", label: "left-1/2 top-[82%]", icon: Sprout },
};

interface PurposeMapProps {
  answers?: Partial<Record<CircleId, string>>;
  highlight?: readonly CircleId[];
  onEdit?: (circle: CircleId) => void;
  className?: string;
}

/** Excerpts stay inside the petals; the full text is available when editing. */
export default function PurposeMap({ answers, highlight, onEdit, className }: PurposeMapProps) {
  return (
    <div
      role="group"
      aria-label="Your purpose map"
      className={cn("relative isolate aspect-square w-full bg-background [container-type:inline-size]", className)}
    >
      {IKIGAI_CIRCLES.map(({ id }) => (
        <Image
          key={id}
          src={`/assets/bloom-${id}.webp`}
          alt=""
          width={700}
          height={700}
          unoptimized
          className={cn(
            "absolute w-[58%] -translate-1/2 mix-blend-multiply transition-opacity duration-700",
            petals[id].image,
            !highlight || highlight.includes(id) ? "opacity-100" : answers?.[id] ? "opacity-50" : "opacity-30"
          )}
        />
      ))}
      <MapSun />
      {IKIGAI_CIRCLES.map(({ id, short, label }) => {
        const { icon: Icon, label: position } = petals[id];
        const answer = answers?.[id]?.trim();
        const content = (
          <>
            <Icon aria-hidden="true" className="size-[5.5cqw]" strokeWidth={1.6} />
            <span className={cn(
              "mt-[1cqw] font-display text-[clamp(12px,3.6cqw,20px)] font-medium leading-tight",
              answer ? "line-clamp-3 max-w-full wrap-anywhere" : "whitespace-nowrap"
            )}>
              {answer || short}
            </span>
          </>
        );
        const classes = cn("absolute flex w-[27%] -translate-1/2 flex-col items-center text-center", position);
        return onEdit ? (
          <button
            key={id}
            type="button"
            className={cn(classes, "rounded-2xl py-1 hover:bg-card/40 focus-visible:outline-2 focus-visible:outline-ring")}
            aria-label={`Edit ${label.toLowerCase()}: ${answer}`}
            onClick={() => onEdit(id)}
          >
            {content}
          </button>
        ) : (
          <div key={id} className={classes} title={label}>{content}</div>
        );
      })}
    </div>
  );
}

function MapSun() {
  return (
    <svg viewBox="0 0 500 500" className="absolute inset-0 size-full" fill="none" aria-hidden="true">
      <g stroke="#b47b2e">
        <circle cx="250" cy="250" r="243" strokeDasharray="1 6" strokeLinecap="round" />
        <circle cx="250" cy="250" r="232" strokeWidth=".65" opacity=".5" />
        {Array.from({ length: 48 }, (_, i) => (
          <path key={i} transform={`rotate(${i * 7.5} 250 250)`} d={`M250 209v-${i % 2 ? 9 : 20}`} strokeWidth="1.3" />
        ))}
        <circle cx="250" cy="250" r="36" fill="var(--paper)" />
        <circle cx="250" cy="250" r="32" strokeWidth=".6" />
      </g>
      {[45, 135, 225, 315].map((angle) => (
        <path key={angle} transform={`rotate(${angle} 250 250)`} fill="#b47b2e" d="M250 0q1 14 11 16-10 2-11 16-1-14-11-16Q249 14 250 0Z" />
      ))}
      <text x="250" y="255" textAnchor="middle" className="fill-primary font-display text-base font-semibold">ikigai</text>
    </svg>
  );
}
