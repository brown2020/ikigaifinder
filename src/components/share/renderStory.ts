import type { PurposePortrait } from "@/types";
import { landscapes } from "@/utils/portraits";

export interface StoryProps {
  kind: "futures" | "purpose" | "friends";
  portraits: PurposePortrait[];
  counts?: number[];
  landscapeIndex?: number;
}

async function loadImage(src: string) {
  const image = new Image();
  image.src = src;
  await image.decode();
  return image;
}

// Keep each text block in its own band, even after a very long edit.
function fitLines(ctx: CanvasRenderingContext2D, text: string, font: string, size: number, height: number) {
  const words = text.trim().split(/\s+/);
  const measure = (line: string) => ctx.measureText(line).width;
  for (; ; size -= 2) {
    ctx.font = `${size}px ${font}`;
    const leading = size * 1.2;
    const limit = Math.floor(height / leading);
    const width = measure(words.join(" "));
    const target = Math.min(900, width * 1.12 / Math.max(1, Math.ceil(width / 900)));
    const lines = [""];
    for (const word of words) {
      if (lines.length > limit) break;
      const index = lines.length - 1;
      const next = lines[index] ? `${lines[index]} ${word}` : word;
      if (measure(next) <= (lines[index] ? target : 900)) lines[index] = next;
      else if (measure(word) > 900) {
        for (const char of lines[index] ? ` ${word}` : word) {
          if (lines.length > limit) break;
          const last = lines.length - 1;
          if (measure(lines[last] + char) > 900) lines.push(char);
          else lines[last] += char;
        }
      } else lines.push(word);
    }
    if (lines.length <= limit) return { lines, leading };
    if (size <= 28) {
      lines.length = limit;
      const last = Array.from(lines.pop() ?? "");
      while (measure(last.join("") + "…") > 900) last.pop();
      return { lines: [...lines, last.join("").trimEnd() + "…"], leading };
    }
  }
}

export async function renderStory({ kind, portraits, counts, landscapeIndex = 0 }: StoryProps, heading: string) {
  const single = kind === "purpose";
  const styles = getComputedStyle(document.documentElement);
  const display = `${styles.getPropertyValue("--font-fraunces").trim() || "Georgia"}, serif`;
  const sans = `${styles.getPropertyValue("--font-geist").trim() || "Arial"}, sans-serif`;
  const [logo, images] = await Promise.all([
    loadImage("/assets/logo.svg"),
    Promise.all(portraits.map((_, i) => loadImage(`/assets/future-${landscapes[single ? landscapeIndex : i]}.webp`))),
    // Load only the primary faces. A missing local fallback must not block the export.
    Promise.allSettled([
      document.fonts.load(`52px ${display.split(",")[0]}`),
      document.fonts.load(`34px ${sans.split(",")[0]}`),
    ]),
  ]);
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1920;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable");
  const alt: string[] = [];
  const label = (text: string, y: number, font: string, size: number, height: number, color: string) => {
    if (!text) return;
    const { lines, leading } = fitLines(ctx, text, font, size, height);
    ctx.fillStyle = color;
    lines.forEach((line, i) => ctx.fillText(line, 540, y + (i - (lines.length - 1) / 2) * leading, 900));
    alt.push(lines.join(" "));
  };

  ctx.fillStyle = "#faf7f2";
  ctx.fillRect(0, 0, 1080, 1920);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.drawImage(logo, 502, 106, 76, 76);
  label(heading, 254, display, 88, 110, "#1f1a17");

  portraits.forEach(({ title, qualities, statement }, i) => {
    const y = 350 + i * 448;
    const h = single ? 560 : 174;
    const width = single ? 800 : 900;
    const scale = Math.max(width / images[i].width, h / images[i].height);
    const w = images[i].width * scale;
    const height = images[i].height * scale;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(540 - width / 2, y, width, h, single ? [400, 400, 20, 20] : 87);
    ctx.clip();
    ctx.drawImage(images[i], 540 - w / 2, y + (h - height) / 2, w, height);
    ctx.restore();

    label(title, single ? 1080 : y + 224, display, single ? 96 : 54, single ? 230 : 70, "#1f1a17");
    const color = ["#963314", "#28655f", "#44527a"][single ? landscapeIndex : i];
    if (kind === "friends" && counts) {
      const votes = `${counts[i]} ${counts[i] === 1 ? "vote" : "votes"}`;
      ctx.fillStyle = "#faf7f2";
      ctx.beginPath();
      ctx.roundRect(734, y + 51, 216, 72, 36);
      ctx.fill();
      ctx.fillStyle = color;
      ctx.font = `600 36px ${sans}`;
      ctx.fillText(votes, 842, y + 87, 184);
      alt.push(votes);
    }
    label(qualities.join(" · "), single ? 1250 : y + 278, sans, single ? 40 : 32, single ? 90 : 40, color);
    label(statement, single ? 1460 : y + 364, sans, single ? 54 : 34, single ? 300 : 130, "#433831");
  });
  label("ikigaifinder.ai", 1750, sans, 34, 44, "#6b625a");

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("PNG unavailable");
  const file = new File([blob], `${heading.toLowerCase().replaceAll(" ", "-")}.png`, { type: "image/png" });
  return { file, alt: alt.join("\n") };
}
