import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import IkigaiCard from "@/components/ikigai/IkigaiCard";
import { DEFAULT_COVER } from "@/constants/ikigai";
import type { CardArtwork, CardRecovery, CardRenderInput } from "@/types";
import { safeHtml2Canvas } from "@/utils/canvasUtils";
import { displayStatement } from "@/utils/ikigaiList";

const endpoint = (uid: string) => `/api/admin/users/${uid}/render`;

async function check(response: Response) {
  if (response.status === 403) throw new Error("Admin session expired");
  if (response.status === 409) {
    const details = await response.json().catch(() => null);
    throw new Error(details?.error || "The card or artwork changed. Refresh and compare again.");
  }
  if (response.status === 413) throw new Error("Image too large to process.");
  if (response.status === 404) throw new Error("Image file not found.");
  if (response.status === 422) throw new Error("Invalid card image. Create a new preview.");
  if (!response.ok) throw new Error("Could not verify the image");
}

export async function readStatement(input: CardRenderInput, signal: AbortSignal) {
  const response = await fetch(`${endpoint(input.uid)}/ocr`, {
    method: "POST", headers: { "X-Card-Revision": input.revision }, signal,
  });
  if (response.status === 503) throw new Error("Couldn’t read the card. Type its original statement below.");
  await check(response);
  const { statement } = await response.json();
  if (!statement) throw new Error("No statement recognized. Type the wording from the original.");
  return statement as string;
}

async function capture(input: CardRenderInput, imageUrl: string) {
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;left:-600px;top:0;width:540px;pointer-events:none";
  host.setAttribute("aria-hidden", "true");
  document.body.append(host);
  const root = createRoot(host);
  try {
    flushSync(() => root.render(
      <IkigaiCard name={input.name} statement={input.statement} imageUrl={imageUrl} date={new Date(input.savedAt)} />
    ));
    const card = host.firstElementChild;
    const image = host.querySelector("img");
    const text = host.querySelector("p");
    if (!(card instanceof HTMLElement) || !image || !text) throw new Error("Card unavailable");
    const style = getComputedStyle(text);
    await Promise.all([image.decode(), document.fonts.load(`${style.fontWeight} ${style.fontSize} ${style.fontFamily}`, input.statement)]);
    await document.fonts.ready;
    const panel = text.parentElement!;
    if (panel.offsetHeight > card.clientHeight || panel.scrollWidth > panel.clientWidth) {
      throw new Error("Text does not fit");
    }
    return await safeHtml2Canvas(card, { scale: 2, allowTaint: false });
  } finally {
    root.unmount();
    host.remove();
  }
}

export async function renderCard(input: CardRenderInput, signal: AbortSignal, artwork?: CardArtwork) {
  if (input.isCurrent) return null;
  const statement = displayStatement(input.statement);
  if (!statement) throw new Error("Missing statement. Recover it in Re-render card.");
  const requested = artwork === "saved" ? "auto" : artwork;
  const response = await fetch(endpoint(input.uid), {
    headers: { "X-Card-Revision": input.revision, ...(requested && { "X-Card-Background": requested }) },
    cache: "no-store", signal,
  });
  if (response.headers.get("X-Card-Current") === "1") return null;
  await check(response);
  const version = response.headers.get("X-Card-Version");
  if (!version) throw new Error("Missing image version");
  const generation = response.headers.get("X-Original-Generation");
  const historyId = response.headers.get("X-Card-History") ?? undefined;
  const replacement = response.headers.get("X-Card-Fallback");
  const fallback = replacement === "forest" || replacement === "restored";
  const resolved = historyId ? "history" : fallback ? replacement : artwork;
  const recovery: CardRecovery | undefined = resolved ? { statement, artwork: resolved, historyId } : undefined;
  const background = response.status === 204 ? await fetch(DEFAULT_COVER, { signal }) : response;
  await check(background);
  const url = URL.createObjectURL(await background.blob());
  try {
    const canvas = await capture({ ...input, statement }, url);
    const png = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!png || canvas.width !== 1080 || canvas.height !== 1080) throw new Error("Invalid render");
    return { canvas, png, version, recovery, generation, fallback };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export type Preview = NonNullable<Awaited<ReturnType<typeof renderCard>>>;

export async function saveRender(uid: string, { png, version, recovery }: Preview, signal: AbortSignal) {
  let body: FormData | Blob = png;
  if (recovery) {
    body = new FormData();
    body.set("image", png, "card.png");
    body.set("statement", recovery.statement);
    body.set("artwork", recovery.artwork);
    if (recovery.historyId) body.set("historyId", recovery.historyId);
  }
  const response = await fetch(endpoint(uid), {
    method: "POST", headers: { "X-Card-Version": version }, body, signal,
  });
  if (response.headers.get("X-Card-Current") === "1") return false;
  await check(response);
  if (response.status !== 204) throw new Error("Could not confirm save");
  return true;
}
