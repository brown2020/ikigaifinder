import PurposeMap from "@/components/ikigai/PurposeMap";
import JourneyGate from "@/components/journey/JourneyGate";
import QuickQuestionnaire from "@/components/journey/QuickQuestionnaire";
import { Eyebrow } from "@/components/ui/Eyebrow";
import { Skeleton } from "@/components/ui/Skeleton";

export default function Home() {
  return (
    <JourneyGate fallback={<Opening />}>
      <QuickQuestionnaire />
    </JourneyGate>
  );
}

function Opening() {
  return (
    <section aria-busy="true" className="mx-auto grid w-full max-w-xl grow content-center items-center gap-6 px-5 py-8 md:max-w-6xl md:grid-cols-2 md:gap-10 md:px-8 lg:gap-20">
      <div>
        <Eyebrow>Find your ikigai · 1 of 4</Eyebrow>
        <h1 className="mt-4 font-display text-4xl font-semibold leading-[1.05] tracking-tight sm:text-6xl">
          When do you feel <em className="font-normal text-primary">most alive?</em>
        </h1>
        <p className="mt-4 text-muted-foreground">Four questions to map what matters to you and imagine three possible futures.</p>
        <Skeleton className="mt-6 hidden h-60 md:block" />
      </div>
      <PurposeMap className="mx-auto max-w-[190px] md:max-w-none" />
    </section>
  );
}
