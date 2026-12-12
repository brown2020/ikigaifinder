import Link from "next/link";
import PurposeMap from "@/components/ikigai/PurposeMap";
import StartButton from "@/components/home/StartButton";
import { Eyebrow } from "@/components/ui/Eyebrow";
import { IKIGAI_CIRCLES, IKIGAI_INTERSECTIONS } from "@/constants/ikigai";
import { STEPPER_QUESTIONS_JSON } from "@/constants/questions";
import { quickQuestions } from "@/utils/quickReflection";

const colorOf = Object.fromEntries(IKIGAI_CIRCLES.map((c) => [c.id, c.color]));
const labelOf = Object.fromEntries(IKIGAI_CIRCLES.map((c) => [c.id, c.label.toLowerCase()]));

const STEPS = [
  {
    title: "Reflect",
    body: "Answer four questions and explore how your words connect on a personal purpose map. No account needed.",
  },
  {
    title: "Choose",
    body: "AI drafts ikigai statements from your own words and shows how strongly each one draws on every overlap. Steer it, edit it, pick one.",
  },
  {
    title: "Keep it close",
    body: "Turn your statement into a card with a background painted for it. Download it, or share a link when you're ready.",
  },
];

const EXAMPLES = [
  "My ikigai is to help small manufacturers cut their energy waste.",
  "My ikigai is to coach new nurses through their first hard year.",
  "My ikigai is to run weekend retreats where burned-out founders learn to rest.",
];

export default function HomePage(): React.ReactElement {
  return (
    <>
      <section className="relative overflow-hidden">
        <div className="mx-auto grid w-full max-w-6xl items-center gap-y-5 px-5 pb-14 pt-8 text-center sm:px-8 md:grid-cols-[1.1fr_1fr] md:gap-x-12 md:pb-20 md:pt-20 md:text-left lg:pb-28">
          <div className="animate-rise md:self-end">
            <Eyebrow>生き甲斐 · a reason for being</Eyebrow>
            <h1 className="mt-4 font-display text-[2.5rem] font-semibold leading-[1.04] tracking-tight sm:text-6xl lg:text-7xl">
              Find what makes life feel like <em className="font-normal text-primary">yours</em>.
            </h1>
          </div>
          <PurposeMap className="mx-auto max-w-[min(33svh,320px)] animate-fade-in md:col-start-2 md:row-span-2 md:row-start-1 md:max-w-[500px]" />
          <div className="animate-rise md:self-start">
            <p className="mx-auto max-w-xl text-muted-foreground sm:text-xl">
              Ikigai is a Japanese word for a reason to get up in the morning. Four questions turn everyday moments into a map of what matters to you.
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-4 md:mt-9 md:justify-start">
              <StartButton />
              <Link href="/ikigai-finder?step=1" className="text-sm font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
                Or take the full 10-minute reflection
              </Link>
            </div>
            <p className="mt-4 text-sm text-muted-foreground md:mt-6">Free · about 2 minutes · no sign-up for your map</p>
          </div>
        </div>
      </section>

      <section className="border-y border-border bg-card">
        <div className="mx-auto w-full max-w-6xl px-5 py-20 sm:px-8">
          <div className="max-w-2xl">
            <Eyebrow>The four circles</Eyebrow>
            <h2 className="mt-3 font-display text-3xl font-semibold tracking-tight sm:text-4xl">
              Four honest questions, asked one at a time
            </h2>
          </div>
          <ul className="mt-12 grid gap-px overflow-hidden rounded-2xl border border-border bg-border sm:grid-cols-2 lg:grid-cols-4">
            {quickQuestions(STEPPER_QUESTIONS_JSON).map(({ circle, question }) => (
              <li key={circle.id} className="bg-card p-6">
                <span className="block size-3 rounded-full" style={{ backgroundColor: circle.color }} aria-hidden="true" />
                <h3 className="mt-5 font-display text-xl font-semibold">{circle.label}</h3>
                <p className="mt-3 text-muted-foreground">&ldquo;{question.label}&rdquo;</p>
              </li>
            ))}
          </ul>
          <dl className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {IKIGAI_INTERSECTIONS.map((x) => (
              <div key={x.key}>
                <dt className="flex items-center gap-2 font-medium">
                  <span className="flex -space-x-1" aria-hidden="true">
                    {x.between.map((id) => (
                      <span key={id} className="size-3 rounded-full ring-2 ring-card" style={{ backgroundColor: colorOf[id] }} />
                    ))}
                  </span>
                  {x.label}
                </dt>
                <dd className="mt-1 text-sm text-muted-foreground">
                  Where {labelOf[x.between[0]]} meets {labelOf[x.between[1]]}.
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <section id="how-it-works" className="scroll-mt-20">
        <div className="mx-auto w-full max-w-6xl px-5 py-20 sm:px-8">
          <Eyebrow>How it works</Eyebrow>
          <h2 className="mt-3 max-w-2xl font-display text-3xl font-semibold tracking-tight sm:text-4xl">
            From a blank page to a sentence you believe
          </h2>
          <ol className="mt-12 grid gap-10 md:grid-cols-3">
            {STEPS.map((step, i) => (
              <li key={step.title} className="border-t border-border-strong pt-6">
                <span className="font-display text-5xl font-light text-primary">{i + 1}</span>
                <h3 className="mt-4 font-display text-xl font-semibold">{step.title}</h3>
                <p className="mt-2 text-muted-foreground">{step.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="bg-foreground text-background">
        <div className="mx-auto w-full max-w-6xl px-5 py-20 sm:px-8">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#e8836b]">What a finished statement sounds like</p>
          <ul className="mt-10 grid gap-8 md:grid-cols-3">
            {EXAMPLES.map((text) => (
              <li key={text}>
                <blockquote className="font-display text-2xl leading-snug">{text}</blockquote>
              </li>
            ))}
          </ul>
          <p className="mt-10 text-sm text-[#b8aca0]">Illustrative examples. Yours is written from your own answers.</p>
        </div>
      </section>

      <section>
        <div className="mx-auto flex w-full max-w-3xl flex-col items-center px-5 py-24 text-center sm:px-8">
          <h2 className="font-display text-4xl font-semibold tracking-tight sm:text-5xl">Ready when you are.</h2>
          <p className="mt-4 text-lg text-muted-foreground">Your answers stay private. Sharing is off until you turn it on.</p>
          <StartButton className="mt-8" />
        </div>
      </section>
    </>
  );
}
