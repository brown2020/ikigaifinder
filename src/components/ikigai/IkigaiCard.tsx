import Image from "next/image";
import { DEFAULT_COVER } from "@/constants/ikigai";
import SafeImage from "@/components/ui/SafeImage";
import { displayStatement } from "@/utils/ikigaiList";
import { usablePersonName } from "@/utils/personName";

export type CardFormat = "square" | "story" | "wide";

const ASPECT: Record<CardFormat, string> = {
  square: "aspect-square",
  story: "aspect-[9/16]",
  wide: "aspect-[1.91/1]",
};

interface IkigaiCardProps {
  id?: string;
  /** Square for the saved card; story (9:16) and wide (LinkedIn, 1.91:1) for extra downloads. */
  format?: CardFormat;
  statement: string;
  name?: string;
  date?: Date | null;
  imageUrl?: string;
  priority?: boolean;
}

/**
 * The shareable card. Styled inline with hex/rgba values and container-relative
 * units so html2canvas reproduces it faithfully at any capture scale. Sizes use
 * cqmin so type scales with the card's shorter side in every format.
 */
export default function IkigaiCard({ id, format = "square", statement, name, date, imageUrl, priority }: IkigaiCardProps) {
  const text = displayStatement(statement);
  const label = usablePersonName(name);
  const size = text.length > 320 ? 3.6 : text.length > 210 ? 4.4 : text.length > 130 ? 5.2 : 6.2;
  const shade = text.length > 210 ? 100 : text.length > 130 ? 92 : 78;
  // Stories are viewed full-screen on phones and wide cards have spare width, so the statement can run larger.
  const k = { square: 1, story: 1.3, wide: 1.4 }[format];
  return (
    <div
      id={id}
      className={`relative ${ASPECT[format]} w-full overflow-hidden rounded-2xl`}
      style={{ containerType: "size", backgroundColor: "#1f1a17" }}
    >
      {imageUrl?.startsWith("blob:") ? (
        <Image src={imageUrl} alt="" fill unoptimized loading="eager" className="object-cover" />
      ) : (
        <SafeImage
          src={imageUrl || DEFAULT_COVER}
          alt=""
          fill
          sizes="(max-width: 1024px) 100vw, 600px"
          className="object-cover"
          priority={priority}
        />
      )}
      <div
        className="absolute inset-0"
        style={{
          background: `linear-gradient(to top, rgba(20,16,14,0.9) 0%, rgba(20,16,14,0.63) ${shade * 0.55}%, rgba(20,16,14,0) ${shade}%)`,
        }}
      />
      <div
        className="absolute inset-x-0 bottom-0"
        style={{ padding: "0 7cqmin 6cqmin", color: "#faf7f2" }}
      >
        <div style={{ width: "9cqmin", height: "0.8cqmin", borderRadius: "1cqmin", backgroundColor: "#ff9469" }} />
        <div style={{
          margin: "2.6cqmin 0 2cqmin", fontSize: "3cqmin", fontWeight: 600,
          letterSpacing: "0.1em", color: "#ffd1b8", overflowWrap: "anywhere",
        }}>
          {label ? `${label}'s Ikigai` : "My Ikigai"}
        </div>

        <p
          className="font-display"
          style={{
            fontSize: `${size * k}cqmin`,
            overflowWrap: "anywhere",
            lineHeight: 1.16,
            fontWeight: 600,
            textShadow: "0 0.3cqmin 1.2cqmin rgba(0,0,0,0.45)",
          }}
        >
          {text}
        </p>

        <div
          className="flex items-end justify-between"
          style={{ marginTop: "4cqmin", fontSize: "2.4cqmin", color: "rgba(250,247,242,0.8)" }}
        >
          <span>
            {date?.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })}
          </span>
          <span style={{ letterSpacing: "0.04em" }}>ikigaifinder.ai</span>
        </div>
      </div>
    </div>
  );
}
