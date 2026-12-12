import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import IkigaiCard from "@/components/ikigai/IkigaiCard";
import { DEFAULT_COVER } from "@/constants/ikigai";
import type { CardRenderInput } from "@/types";
import { safeHtml2Canvas } from "@/utils/canvasUtils";

const endpoint = (uid: string) => `/api/admin/users/${uid}/render`;

function check(response: Response) {
  if (response.status === 403) throw new Error("Admin session expired");
  if (response.status === 409) throw new Error("Card changed or artwork unavailable");
  if (!response.ok) throw new Error("Could not verify the image");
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

export async function renderCard(input: CardRenderInput, signal: AbortSignal) {
  if (input.isCurrent) return null;
  if (!input.statement) throw new Error("Missing statement");
  const response = await fetch(endpoint(input.uid), {
    headers: { "X-Card-Revision": input.revision }, cache: "no-store", signal,
  });
  if (response.headers.get("X-Card-Current") === "1") return null;
  check(response);
  const version = response.headers.get("X-Card-Version");
  if (!version) throw new Error("Missing image version");
  const background = response.status === 204 ? await fetch(DEFAULT_COVER, { signal }) : response;
  check(background);
  const url = URL.createObjectURL(await background.blob());
  try {
    const canvas = await capture(input, url);
    const png = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!png || canvas.width !== 1080 || canvas.height !== 1080) throw new Error("Invalid render");
    return { canvas, png, version };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export type Preview = NonNullable<Awaited<ReturnType<typeof renderCard>>>;

export async function saveRender(uid: string, { png, version }: Preview, signal: AbortSignal) {
  const response = await fetch(endpoint(uid), {
    method: "POST", headers: { "X-Card-Version": version, "Content-Type": "image/png" }, body: png, signal,
  });
  if (response.headers.get("X-Card-Current") === "1") return false;
  check(response);
  if (response.status !== 204) throw new Error("Could not confirm save");
  return true;
}
