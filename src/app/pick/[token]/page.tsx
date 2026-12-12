import type { Metadata } from "next";
import { ButtonLink } from "@/components/ui/Button";
import { getBallot } from "@/lib/friendPollServer";
import FriendBallot from "./_components/FriendBallot";

const title = "Which one is me?";
const description = "A friend shared three possible futures. Pick the one that feels most like them, no account needed.";

export const metadata: Metadata = {
  title, description,
  alternates: null,
  robots: { index: false, follow: false },
  referrer: "no-referrer",
  openGraph: { title, description, images: ["/assets/future-valley.webp"] },
  twitter: { card: "summary_large_image", title, description, images: ["/assets/future-valley.webp"] },
};

export default async function PickPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const portraits = await getBallot(token);
  if (!portraits) {
    return (
      <section className="mx-auto max-w-md px-5 py-24 text-center">
        <h1 className="font-display text-3xl font-semibold">This invitation isn’t available</h1>
        <p className="my-5 text-muted-foreground">Check the link or ask your friend for a new one.</p>
        <ButtonLink href="/ikigai-finder/quick">Discover my three futures</ButtonLink>
      </section>
    );
  }
  return <FriendBallot key={token} token={token} portraits={portraits} />;
}
