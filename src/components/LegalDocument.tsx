import type { ReactNode } from "react";
import Link from "next/link";
import { Eyebrow } from "@/components/ui/Eyebrow";
import { textLinkClasses } from "@/components/ui/styles";
import { company } from "@/constants/company";

type Props = {
  title: string;
  effectiveDate: string;
  children: ReactNode;
  sections: { id: string; title: string; content: ReactNode }[];
};

export default function LegalDocument({ title, effectiveDate, children, sections }: Props) {
  const heading = "font-display text-2xl font-semibold tracking-tight text-foreground";
  return (
    <article className="mx-auto w-full max-w-3xl px-5 py-12 sm:px-8 sm:py-20">
      <header>
        <Eyebrow>Ikigai Finder AI</Eyebrow>
        <h1 className="mt-3 font-display text-4xl font-semibold tracking-tight sm:text-5xl">{title}</h1>
        <p className="mt-4 text-sm text-muted-foreground">Effective {effectiveDate}</p>
        <p className="mt-5 text-lg leading-relaxed">{children}</p>
      </header>
      <nav aria-label={`In this ${title}`} className="my-10 rounded-2xl border border-border bg-card p-5 sm:p-6">
        <h2 className="font-medium">On this page</h2>
        <ul className="mt-3 grid gap-x-5 gap-y-2 text-sm sm:grid-cols-2">
          {sections.map(({ id, title }) => (
            <li key={id}><a href={`#${id}`} className={textLinkClasses}>{title}</a></li>
          ))}
          <li><a href="#contact" className={textLinkClasses}>Contact us</a></li>
        </ul>
      </nav>
      <div className="space-y-10 leading-relaxed text-muted-foreground">
        {sections.map(({ id, title, content }) => (
          <section key={id} aria-labelledby={id} className="space-y-4">
            <h2 id={id} className={heading}>{title}</h2>
            {content}
          </section>
        ))}
        <section aria-labelledby="contact" className="space-y-4 border-t border-border pt-8">
          <h2 id="contact" className={heading}>Contact us</h2>
          <address className="not-italic">
            {company.companyName}<br />
            {company.companyAddress}<br />
            {company.companyLocation}<br />
            <a className={textLinkClasses} href={`mailto:${company.companyEmail}`}>{company.companyEmail}</a>
          </address>
          <Link href="/support" className={textLinkClasses}>Get support</Link>
        </section>
      </div>
    </article>
  );
}
