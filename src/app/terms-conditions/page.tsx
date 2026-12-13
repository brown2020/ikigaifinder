import type { Metadata } from "next";
import Link from "next/link";
import LegalDocument from "@/components/LegalDocument";
import { textLinkClasses } from "@/components/ui/styles";
import { company } from "@/constants/company";

export const metadata: Metadata = {
  title: "Terms of Service",
  description: "Terms for using Ikigai Finder AI, generating ideas and images, publishing cards and sharing invitations.",
  alternates: { canonical: "/terms-conditions" },
};

export default function TermsPage() {
  return (
    <LegalDocument title="Terms of Service" effectiveDate="December 12, 2026" sections={sections}>
      These terms are an agreement between you and {company.companyName}, the operator of
      Ikigai Finder AI. They cover our website and mobile app, including public pages and
      voting links. By using the service, you agree to these terms. If you don’t agree, don’t use it.
    </LegalDocument>
  );
}

const sections = [
  {
    id: "account",
    title: "Eligibility and your account",
    content: (
      <>
        <p>You must be at least 18 and legally able to enter this agreement. You can start a reflection without an account. Sign in to save work. A verified sign-in email is required to generate ideas, insights or images and to publish or update a public card. The service is currently free. We may limit requests, especially for AI features, to manage capacity and prevent abuse.</p>
        <p>Use accurate account information. Keep your password and email sign-in links private, and do not share your account. If you think someone has accessed it without permission, <a className={textLinkClasses} href="#contact">contact us</a> promptly. Our <Link className={textLinkClasses} href="/privacy-policy">Privacy Policy</Link> explains how we handle your information and the choices you have.</p>
      </>
    ),
  },
  {
    id: "ai",
    title: "AI is a tool for reflection",
    content: (
      <>
        <p>We use OpenAI to generate possible futures, statements, insights and images from your input. Outputs may be inaccurate, biased, incomplete or similar to content other people receive. A score is a suggestion, not a validated assessment or prediction of success.</p>
        <p>Review results before acting on them or sharing them. The service does not provide medical care, therapy, crisis support, legal or financial advice, or professional career counseling. You make your own decisions. Do not use the service to make decisions about another person’s employment, education, credit or access to essential services.</p>
      </>
    ),
  },
  {
    id: "content",
    title: "Your content and our service",
    content: (
      <>
        <p>You retain your rights in what you submit. Only provide information and images you have permission to use. You may edit, download and share the results you generate, subject to these terms, applicable law and other people’s rights. We do not claim ownership of your personal reflections or guarantee that AI output is unique, copyrightable or free of third-party rights.</p>
        <p>You give us a nonexclusive, worldwide, royalty-free license to host, copy, process, format and display your content as needed to run the service, including through our providers. This lets us generate results, save your work, provide support and carry out your sharing choices. It does not give us permission to publish private reflections or use your card in advertising.</p>
        <p>We and our licensors retain our rights in the app, software, designs, branding and example content. We grant you a limited, nonexclusive, nontransferable right to use the service for personal reflection and sharing under these terms. Viewing someone else’s public card does not give you the right to reuse it.</p>
      </>
    ),
  },
  {
    id: "sharing",
    title: "Publishing, invitations and the gallery",
    content: (
      <>
        <p>Review the name, statement, image and map before publishing. Anyone can open, forward or copy a public page, and search engines may index it. Saving a new card replaces the card on your published page. Unpublish in My ikigai to stop public access.</p>
        <p>While your card is published, we may feature it in the community gallery with your chosen card name, statement and a link to your page. We may remove a card from the gallery without unpublishing your page. When you unpublish or replace your card, it leaves the gallery. We may update the layout of saved cards without changing publication or gallery status. Fictional examples are illustrations, not testimonials or promises of results.</p>
        <p>Anyone with a friend invitation can see the previewed choices and vote. Votes are informal and may not represent unique people. End the invitation separately in My ikigai. Changing your answers or unpublishing a card does not end it. We can’t retrieve copies others have saved or posted, including downloaded stories and screenshots.</p>
      </>
    ),
  },
  {
    id: "conduct",
    title: "Acceptable use and reporting",
    content: (
      <>
        <p>Do not use the service to break the law, impersonate someone, harass or exploit others, distribute harmful or deceptive material, or violate privacy or intellectual property rights. Do not submit confidential information you are not authorized to share.</p>
        <p>Do not access another person’s account, collect users’ information in bulk, manipulate votes, bypass usage limits or safety measures, or interfere with the service. These restrictions do not limit rights the law gives you that cannot be waived.</p>
        <p>To report harmful content or a rights violation, <a className={textLinkClasses} href="#contact">contact us</a> with the relevant page link, a description of the issue and a way to reach you. We may investigate, restrict access or remove content to address violations, protect users or comply with law.</p>
      </>
    ),
  },
  {
    id: "availability",
    title: "Availability and ending your use",
    content: (
      <>
        <p>Features may change or become unavailable because of maintenance, provider outages or service limits. Keep your own copies of work you want to preserve. Third-party services you choose, such as social networks and calendar apps, are governed by their own terms.</p>
        <p>You can stop using the service at any time. Signing out or uninstalling the app does not delete your account. To permanently remove your saved work and end public links, use <Link className={textLinkClasses} href="/profile" prefetch={false}>Profile</Link> → Delete account. We may suspend or terminate access for violations, safety reasons or legal requirements. Contact us if you believe we made a mistake.</p>
      </>
    ),
  },
  {
    id: "liability",
    title: "Warranties and liability",
    content: (
      <>
        <p>To the extent permitted by law, we provide the service “as is” and “as available,” without implied warranties of merchantability, fitness for a particular purpose or non-infringement. We do not guarantee uninterrupted service, error-free results or a particular personal or professional outcome.</p>
        <p>To the extent permitted by law, we are not liable for indirect, incidental, special or consequential damages arising from use of the service. Nothing in these terms excludes liability that cannot lawfully be excluded or limits mandatory consumer protections.</p>
      </>
    ),
  },
  {
    id: "changes",
    title: "Disputes and changes to these terms",
    content: (
      <>
        <p>If you have a concern, please contact us so we can try to resolve it. This does not prevent you from seeking remedies available under applicable law. If a provision is unenforceable, the rest of these terms remain in effect to the extent permitted by law.</p>
        <p>We’ll post updates here with a new effective date. We’ll provide additional notice of material changes and request agreement where required by law. If you do not agree to revised terms, stop using the service before they take effect.</p>
      </>
    ),
  },
];
