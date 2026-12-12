import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import sharp from "sharp";
import createCore from "tesseract.js-core/tesseract-core-simd-lstm.wasm.js";

export function extractStatement(text: string) {
  // Ignore the card title (often an account handle), footer and surrounding artwork.
  const opening = /\bmy\s+\S{4,8}\s+is\s*(?:to|10)\b/i;
  const start = text.search(opening);
  if (start < 0) return "";
  const body = text.slice(start).split(/\n\s*(?:no date|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\w*\s+\d)|(?<=[.!?])\s*\n/i)[0];
  const line = body.replace(opening, "My Ikigai is to").replace(/\s+/g, " ").trim();
  const statement = line.replace(/([.!?])[^a-z0-9]*$/i, "$1");
  return statement.length <= 2000 ? statement : "";
}

/** One isolated in-memory filesystem per read. Never send a private card to a remote OCR service. */
export async function readCardStatement(bytes: Buffer) {
  // Legacy cards used white type in a dark, centered panel.
  const [panel, model, core] = await Promise.all([
    sharp(bytes, { limitInputPixels: 16_000_000 })
      .resize(1500, 1500, { fit: "fill" })
      .extract({ top: 420, left: 170, width: 1160, height: 660 })
      .greyscale().sharpen({ sigma: 2 }).linear(-2.3, 470).png().toBuffer(),
    readFile(join(process.cwd(), "node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz")),
    createCore({ TesseractProgress: () => {} }),
  ]);
  core.FS.writeFile("/eng.traineddata", gunzipSync(model));
  core.FS.writeFile("/input", panel);
  const api = new core.TessBaseAPI();
  try {
    if (api.Init("/", "eng", 1) !== 0) throw new Error("Could not load OCR model");
    api.SetPageSegMode(6); // Single block of text
    if (api.SetImageFile() !== 0) throw new Error("Could not read card");
    return extractStatement(api.GetUTF8Text());
  } finally {
    api.End();
    core.destroy(api);
  }
}
