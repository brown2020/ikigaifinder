import { Pencil } from "lucide-react";
import { IKIGAI_CIRCLES, IKIGAI_INTERSECTIONS, type CircleId } from "@/constants/ikigai";
import { cn } from "@/utils/cn";

const prompts = {
  Passion: "Imagine a free afternoon. How could you use this strength to do more of what you love?",
  Mission: "Picture one person you care about. How could something you love make their day a little better?",
  Vocation: "Imagine someone thanking you for this work. What changed for them because you showed up?",
  Profession: "Picture a workday that leaves you with energy. Where would this strength fit into it?",
};

interface PurposeConnectionsProps {
  answers: Partial<Record<CircleId, string>>;
  selected: number;
  onSelect: (index: number) => void;
  onEdit: (id: CircleId) => void;
}

export default function PurposeConnections({ answers, selected, onSelect, onEdit }: PurposeConnectionsProps) {
  const connection = IKIGAI_INTERSECTIONS[selected];
  const pair = new Set(connection.between);
  return (
    <>
      <p className="text-muted-foreground md:mt-3">
        Try each pairing. Which one feels most like you?
      </p>
      <div role="group" aria-label="Explore connections" className="mt-4 grid grid-cols-2 gap-1.5 min-[370px]:flex md:grid lg:flex">
        {IKIGAI_INTERSECTIONS.map(({ key, label }, index) => (
          <button
            key={key}
            type="button"
            aria-pressed={index === selected}
            onClick={() => onSelect(index)}
            className={cn(
              "grow rounded-full border px-1.5 py-2.5 text-xs font-medium focus-visible:outline-2 focus-visible:outline-ring lg:text-sm",
              index === selected ? "border-foreground bg-foreground text-background" : "border-border-strong hover:bg-muted"
            )}
          >
            {label}
          </button>
        ))}
      </div>
      <div aria-live="polite" aria-atomic="true" className="mt-2">
        {IKIGAI_CIRCLES.filter(({ id }) => pair.has(id)).map(({ id, label, ink }) => (
          <button
            type="button"
            key={id}
            onClick={() => onEdit(id)}
            className="group flex w-full items-center gap-3 border-b border-border py-3 text-left focus-visible:outline-2 focus-visible:outline-ring"
          >
            <span className="min-w-0 grow">
              <span className="block text-xs font-semibold" style={{ color: ink }}>{label}</span>
              <span className="mt-1 line-clamp-2 text-base wrap-anywhere">{answers[id]}</span>
            </span>
            <Pencil className="size-4 shrink-0 text-muted-foreground group-hover:text-primary" aria-hidden="true" />
            <span className="sr-only">Edit answer</span>
          </button>
        ))}
        <p className="mt-5 font-display text-xl leading-snug">{prompts[connection.key]}</p>
      </div>
    </>
  );
}
