import Image from "next/image";
import type { PurposePortrait as Portrait } from "@/types";
import { landscapes } from "@/utils/portraits";
import { cn } from "@/utils/cn";

const inks = ["text-primary-hover", "text-success", "text-skill"];

export function Qualities({ words, index }: { words?: string[]; index: number }) {
  if (!words?.length) return null;
  return (
    <span className={cn("mt-1 block text-xs font-semibold tracking-wide wrap-anywhere", inks[index % inks.length])}>
      {words.join(" · ")}
    </span>
  );
}

export default function PurposePortrait({ portrait, index, compact }: {
  portrait: Portrait;
  index: number;
  compact?: boolean;
}) {
  return (
    <span className={cn("flex w-full items-start gap-3 p-3 text-left", !compact && "lg:flex-col lg:items-center lg:gap-0 lg:p-0 lg:text-center")}>
      <span className={cn("relative shrink-0", !compact && "lg:w-full")}>
        <Image
          src={`/assets/future-${landscapes[index]}.webp`}
          width={900}
          height={270}
          alt=""
          unoptimized
          className={cn("size-14 rounded-full object-cover sm:size-20", !compact && "lg:h-36 lg:w-full lg:rounded-none")}
        />
        <span aria-hidden="true" className="absolute -bottom-2 left-1/2 grid size-7 -translate-x-1/2 place-items-center rounded-full border border-border bg-background font-display text-sm font-semibold">
          {"ABC"[index]}
        </span>
      </span>
      <span className={cn("min-w-0 grow wrap-anywhere", !compact && "lg:px-6 lg:pt-7")}>
        <span className={cn("block font-display text-lg font-semibold leading-tight", !compact && "lg:text-2xl")}>{portrait.title}</span>
        <Qualities words={portrait.qualities} index={index} />
        <span className={cn("mt-2 block text-sm text-muted-foreground", !compact && "lg:mt-4 lg:text-base")}>
          {portrait.statement}
        </span>
      </span>
    </span>
  );
}
