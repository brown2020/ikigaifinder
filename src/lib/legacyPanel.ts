import "server-only";
import sharp from "sharp";

// The legacy export composited a centered 50% black panel with white type.
// Detect the four edges independently: panel height varies with the text.
function panelEdge(pixels: Buffer, size: number, vertical: boolean, reverse: boolean) {
  const start = Math.round(size * (vertical ? 0.07 : 0.14));
  const end = Math.round(size * (vertical ? 0.16 : 0.42));
  const margin = Math.round(size * (vertical ? 0.42 : 0.15));
  let best = 0;
  let edge = 0;
  for (let d = start; d <= end; d++) {
    const axis = reverse ? size - 1 - d : d;
    const step = (reverse ? -1 : 1) * (vertical ? 1 : size) * 3;
    let score = 0;
    for (let t = margin; t < size - margin; t++) {
      const index = (vertical ? t * size + axis : axis * size + t) * 3;
      for (let c = 0; c < 3; c++) {
        const outside = pixels[index + c - 2 * step];
        const inside = pixels[index + c + step];
        score += outside - inside - Math.abs(outside - 2 * inside) * 0.5;
      }
    }
    if (score > best) {
      best = score;
      edge = axis;
    }
  }
  return best / (3 * (size - 2 * margin)) > 5 ? edge : 0;
}

/** Approximate only the covered pixels; keep the exposed artwork untouched. */
export async function restorePanelArtwork(bytes: Buffer) {
  const image = sharp(bytes, { limitInputPixels: 16_000_000 });
  const { width, height } = await image.metadata();
  if (width < 240 || Math.abs(width - height) > 2) return null;
  const size = Math.min(width, 1080);
  const pixels = await image.resize(size, size).removeAlpha().toColourspace("srgb").raw().toBuffer();
  const left = panelEdge(pixels, size, true, false);
  const right = panelEdge(pixels, size, true, true);
  const top = panelEdge(pixels, size, false, false);
  const bottom = panelEdge(pixels, size, false, true);
  if (!left || !right || !top || !bottom ||
    Math.abs(left + right + 1 - size) > size * 0.012 ||
    Math.abs(top + bottom + 1 - size) > size * 0.012) return null;

  const mask = Buffer.alloc(size * size, 255);
  let letters = 0;
  for (let y = top; y <= bottom; y++) {
    for (let x = left; x <= right; x++) {
      const p = y * size + x;
      const i = p * 3;
      if (x === left || x === right || y === top || y === bottom) {
        mask[p] = 0;
      } else if (Math.max(pixels[i], pixels[i + 1], pixels[i + 2]) > 132) {
        mask[p] = 0;
        letters++;
      } else {
        for (let c = 0; c < 3; c++) pixels[i + c] = Math.min(255, pixels[i + c] * 2);
      }
    }
  }
  const density = letters / ((bottom - top) * (right - left));
  if (density < 0.005 || density > 0.35) return null;

  // Remove antialiased fringes too. Fill inwards from the intact artwork and
  // smooth the joins without modifying pixels outside the mask.
  const shape = { width: size, height: size };
  const alpha = await sharp(mask, { raw: { ...shape, channels: 1 } }).greyscale()
    .dilate(Math.ceil(size / 400)).raw().toBuffer();
  interpolate(pixels, alpha, size);
  return sharp(pixels, { raw: { ...shape, channels: 3 } }).png().toBuffer();
}

function interpolate(pixels: Buffer, alpha: Buffer, width: number) {
  const holes: number[] = [];
  const steps = [-1, 1, -width, width];
  for (let i = 0; i < alpha.length; i++) {
    if (!alpha[i] && steps.some((step) => alpha[i + step] === 255)) {
      holes.push(i);
      alpha[i] = 1;
    }
  }
  for (const i of holes) {
    let r = 0, g = 0, b = 0, count = 0;
    for (const step of steps) {
      const j = i + step;
      if (alpha[j] === 255) {
        r += pixels[j * 3];
        g += pixels[j * 3 + 1];
        b += pixels[j * 3 + 2];
        count++;
      } else if (!alpha[j]) {
        holes.push(j);
        alpha[j] = 1;
      }
    }
    pixels[i * 3] = r / count;
    pixels[i * 3 + 1] = g / count;
    pixels[i * 3 + 2] = b / count;
    alpha[i] = 255;
  }
  for (let pass = 0; pass < 12; pass++) {
    for (const i of holes) {
      for (let c = 0; c < 3; c++) {
        const j = i * 3 + c;
        pixels[j] = Math.round((pixels[j - 3] + pixels[j + 3] + pixels[j - 3 * width] + pixels[j + 3 * width]) / 4);
      }
    }
  }
}
