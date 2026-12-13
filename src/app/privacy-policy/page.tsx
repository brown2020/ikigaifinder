import type { Metadata } from "next";
import Link from "next/link";
import LegalDocument from "@/components/LegalDocument";
import { textLinkClasses } from "@/components/ui/styles";
import { company } from "@/constants/company";
import AnalyticsChoice from "./_components/AnalyticsChoice";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description: "How Ikigai Finder AI uses your reflections, what you can share, and how to control analytics or delete your data.",
  alternates: { canonical: "/privacy-policy" },
};

export default function PrivacyPolicy() {
  return (
    <LegalDocument title="Privacy Policy" effectiveDate="December 12, 2026" sections={sections}>
      {company.companyName} operates Ikigai Finder AI on the web and in the mobile app.
      Your reflections are not public by default. You decide whether to publish a card
      or invite friends to vote. Published cards may be featured in our community gallery.
    </LegalDocument>
  );
}

const sections = [
  {
    id: "collection",
    title: "What we collect and why",
    content: (
      <>
        <p><strong>Before sign-in.</strong> We save draft answers in this browser when storage is available. When you sign in, a more complete draft can become part of your account. On a shared device, clear site data before someone else signs in.</p>
        <p><strong>Account and support.</strong> We use your email, account ID, sign-in method, verification status and sign-in dates to identify you and protect your account. We receive details such as your name, email and photo from Google if you sign in with Google. We store profile details you provide and use messages you send us to respond to you.</p>
        <p><strong>Your journey.</strong> We save answers, guidance, generated ideas and scores, favorites, choices, reports, steps, check-ins, image prompts, images and cards so you can return to them. Your words can reveal sensitive information. Leave out medical records, financial details, passwords and other people’s private information.</p>
        <p><strong>Operating the service.</strong> We and our providers may process IP addresses, browser and device information, requested URLs, timestamps, errors and request counts to deliver pages, troubleshoot failures, prevent misuse and enforce generation limits.</p>
      </>
    ),
  },
  {
    id: "ai",
    title: "AI and optional dictation",
    content: (
      <>
        <p>When you request ideas or insights, we send relevant answers and, as needed, your guidance, previous ideas or chosen statement to OpenAI. Refining a future sends that future and your note. We save the resulting ideas in your journey, not the one-time refinement note. We use check-in feedback to suggest a next step without sending that feedback to OpenAI.</p>
        <p>For an AI cover, OpenAI receives an image prompt with your chosen style and scene. If you leave the scene blank, the prompt can include your statement. OpenAI may retain inputs and outputs under its <a className={textLinkClasses} href="https://platform.openai.com/docs/guides/your-data">API data controls</a>. The suggestions are for you to evaluate. We don’t use scores to decide eligibility for employment or other services.</p>
        <p>If you choose dictation, your browser or device may send audio to its speech recognition provider. Ikigai Finder receives the transcript, not a recording. The text becomes part of your answer. You can type instead or revoke microphone access in your device settings.</p>
      </>
    ),
  },
  {
    id: "sharing",
    title: "Cards, the gallery and friend votes",
    content: (
      <>
        <p><strong>Public page.</strong> Publishing makes your saved card, the name on it, statement and matching map words accessible to anyone with the link, including search engines. The URL includes your account ID. Saving a replacement card updates the published page. Unpublish it in My ikigai to stop public access.</p>
        <p><strong>Gallery.</strong> Our team can select any published card, including one published earlier, for the public gallery. The gallery shows the card, your chosen card name, statement and a link to your public page. It does not add your account email or other profile details. When you unpublish or save a replacement card, the featured card is removed. A replacement must be selected again.</p>
        <p><strong>Layout updates.</strong> We may refresh the formatting of saved cards, including private ones, without changing publication or gallery status. We use the name saved on the card or “My Ikigai”, not your account name. We keep previous images in your account so we can restore them if needed.</p>
        <p><strong>Friend invitations.</strong> Anyone with an invitation link can view the three titles, qualities and statements you previewed and vote without signing in. Changing answers or unpublishing a card does not change the invitation. End it in My ikigai to remove the invitation, vote totals and server-side voting markers.</p>
        <p>To limit repeat votes, we save a random code in the voter’s browser and store a hashed marker for that invitation separately from the totals. We check whether a signed-in voter owns the invitation. We don’t attach a name or account to a vote. The creator sees totals, not individual votes.</p>
        <p><strong>Exports.</strong> Story images are created in your browser and may include statements and vote totals. Review them before sharing. We can’t recall downloads, screenshots, cached previews or copies other people or platforms keep.</p>
      </>
    ),
  },
  {
    id: "access",
    title: "Who can access information",
    content: (
      <>
        <p>Vercel hosts the service. Google Firebase handles sign-in, database and file storage, and optional analytics. OpenAI processes generation requests as described above. Providers may process information in the United States or other countries where privacy protections differ from those where you live.</p>
        <p>The site administrator can view account and profile details, sign-in information, your chosen statement and current saved card, even if unpublished, for support and review. The directory does not display questionnaire answers, private reports, steps or check-ins.</p>
        <p>Firebase or Resend may send a verification link to your unverified sign-in address when you register, request another link or receive a verification reminder from an administrator. These messages don’t contain your reflections. You can ignore the link if you didn’t create the account.</p>
        <p>We use Resend for support replies, essential account notices and, if you opt in, reminders to return to your journey. Notices and journey reminders can be sent to groups based on activity dates and whether you have a purpose, Moonshot, image, saved card or publication recorded. Each goes separately to a verified sign-in address. Resend processes your address, the subject, message and delivery information. We don’t use account notices for marketing.</p>
        <p>Reminders are off by default. Turn them on or off in <Link className={textLinkClasses} href="/profile" prefetch={false}>Profile</Link> or use the unsubscribe link in a reminder. We store your subscribed address, opt-in date and a random unsubscribe code until you unsubscribe or delete your account. Unsubscribing doesn’t affect essential notices or support replies.</p>
        <p>We may disclose information when required by law or as necessary to protect people, investigate abuse or defend legal rights. If you use an external service to share content, that service handles it under its own policies.</p>
      </>
    ),
  },
  {
    id: "cookies",
    title: "Cookies and analytics choices",
    content: (
      <>
        <p>We use a session cookie and browser storage for sign-in, email links, drafts, votes and your privacy preference. These functions work without analytics. The website remembers your analytics choice for up to one year.</p>
        <p>If you accept, Google Analytics for Firebase uses cookies and device identifiers to measure visits, steps such as choosing a purpose, and whether a session began from a friend’s invitation. Our app’s measurement events exclude answers, voice, check-in feedback, account IDs and invitation links. We don’t log invitation page views.</p>
        <p>Analytics stays off unless you accept. On the website, choose Decline to keep it off. After you choose, use Reset analytics choice here to withdraw consent or decide again. This reloads the page with analytics off. Repeat in each browser. The in-app browser does not show the website banner.</p>
        <p>Clearing site data also removes local preferences and drafts and may sign you out. Changing your choice does not erase earlier measurements.</p>
        <AnalyticsChoice />
        <p>We do not sell personal information or share it for cross-context behavioral advertising. The app does not change its behavior in response to the legacy Do Not Track signal. Third-party services such as Google may collect information across sites and apps under their own <a href="https://policies.google.com/technologies/partner-sites" className={textLinkClasses}>privacy practices</a>.</p>
      </>
    ),
  },
  {
    id: "retention",
    title: "Retention, security and deletion",
    content: (
      <>
        <p>We generally keep your saved work while your account exists, unless you remove it or newer entries replace it. Guest drafts can remain on the device until imported or cleared. We keep support and operational records as needed to resolve requests, protect the service and meet legal obligations. Providers’ logs and backups may have separate retention periods.</p>
        <p>We use verified sessions and access controls to restrict access to account data. No system can guarantee absolute security. Keep sign-in links private and sign out on shared devices.</p>
        <p>To permanently delete your account, go to <Link className={textLinkClasses} href="/profile" prefetch={false}>Profile</Link> → Delete account and type <strong>DELETE ACCOUNT</strong>. This removes your sign-in, profile, saved work, stored images, gallery entry, generation counters and any invitation you created. It does not clear other devices, third-party copies or separate provider records. If you cannot sign in, contact us.</p>
      </>
    ),
  },
  {
    id: "rights",
    title: "Your privacy rights",
    content: (
      <>
        <p>You can edit your profile, revisit answers and manage public links in the app. Depending on where you live, including California, you may have rights to know how information is used and disclosed, obtain a copy, correct or delete it, limit certain uses of sensitive information, object to processing, or opt out of sales, sharing for targeted advertising or certain profiling.</p>
        <p>To make a request or appeal a decision, <a href="#contact" className={textLinkClasses}>email or write to us</a> with your account email and what you need. Don’t send your password or sign-in link. We may ask you to verify account ownership or an authorized agent’s permission. We won’t discriminate against you for exercising your rights. You may also contact your local privacy authority.</p>
        <p>Where a legal basis is required, we rely on providing the service you request, our legitimate interests in maintaining and securing it, compliance with legal obligations, and consent where required, including for optional analytics. Withdrawing consent does not affect earlier lawful processing.</p>
      </>
    ),
  },
  {
    id: "age-and-changes",
    title: "Age limits and policy updates",
    content: (
      <>
        <p>Ikigai Finder is for adults 18 and older, as explained in our <Link href="/terms-conditions" className={textLinkClasses}>Terms of Service</Link>. If you believe a child has provided personal information, contact us so we can investigate and remove it.</p>
        <p>We’ll post revisions here with a new effective date. For material changes, we’ll provide additional notice and seek consent where required by law.</p>
      </>
    ),
  },
];
