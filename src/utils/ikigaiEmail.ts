import { IKIGAI_LINK } from "@/constants/adminEmail";
import { absoluteSiteUrl } from "@/utils/siteUrl";

/** Only a published card's public address may include the recipient's account ID. */
export function renderIkigaiEmail(message: string, uid: string, published: boolean) {
  if (!message.includes(IKIGAI_LINK)) return message;
  const path = published && /^[A-Za-z0-9]{1,128}$/.test(uid) ? `/ikigai/${uid}` : "/my-ikigai";
  return message.replaceAll(IKIGAI_LINK, absoluteSiteUrl(path));
}
