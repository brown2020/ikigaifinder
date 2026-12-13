import type { Metadata } from "next";
import { requirePageSession } from "@/lib/auth/requirePage";
import { journeyReminders } from "@/lib/journeyReminders";
import ProfilePage from "./_components/profile-page";

export const metadata: Metadata = { title: "Profile" };

export default async function Profile() {
  await requirePageSession("/profile");
  const reminders = await journeyReminders().catch(() => null);
  return <ProfilePage reminders={reminders} />;
}
