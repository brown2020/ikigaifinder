import { redirect } from "next/navigation";
import { getOptionalServerUid } from "@/lib/auth/session-server";
import { getIkigaiSummary } from "@/lib/ikigaiServer";

// Private email links carry no identity. Resolve the owner only after sign-in.
export default async function MyIkigai() {
  const uid = await getOptionalServerUid();
  if (!uid) redirect("/login?redirect=/my-ikigai");
  const { coverImage } = await getIkigaiSummary(uid);
  redirect(coverImage ? `/ikigai/${encodeURIComponent(uid)}` : "/dashboard");
}
