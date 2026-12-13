import { z } from "zod";
import { adminDb } from "@/firebase/firebaseAdmin";

export const maxDuration = 60;

function page(body: string, status = 200) {
  return new Response(`<!doctype html><html lang="en"><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <title>Ikigai Finder email reminders</title>
    <main><h1>Ikigai Finder email reminders</h1>${body}</main></html>`, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex",
      "Content-Security-Policy": "default-src 'none'; form-action 'self'; frame-ancestors 'none'",
    },
  });
}

// Link scanners may follow a GET. Only an explicit form submission or one-click POST opts out.
export function GET() {
  return page(`<p>Stop optional reminders? You’ll still receive essential account notices.</p>
    <form method="post"><button name="List-Unsubscribe" value="One-Click">Unsubscribe</button></form>`);
}

export async function POST(request: Request) {
  const token = z.uuid().safeParse(new URL(request.url).searchParams.get("token")).data;
  if (!token) return page("<p>Invalid link. You can also turn off reminders in Profile.</p>", 400);
  try {
    const result = await adminDb.collection("_journeyReminders").where("token", "==", token).limit(1).get();
    const preference = result.docs[0];
    if (preference) await preference.ref.delete({ lastUpdateTime: preference.updateTime });
    return page("<p>This reminder subscription is no longer active.</p>");
  } catch {
    return page("<p>Couldn’t unsubscribe. Try again or turn off reminders in Profile.</p>", 503);
  }
}
