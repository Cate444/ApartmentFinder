import Link from "next/link";
import HouseMark from "@/app/_components/house-mark";

// One big "start" button, with previous searches as a smaller link underneath
function ChoiceCards() {
  return (
    <div className="mx-auto mt-10 flex max-w-xl flex-col items-center">
      <Link
        href="/searches/new"
        className="group flex w-full flex-col items-center rounded-3xl bg-brand-600 px-8 py-9 text-center text-white shadow-lg transition hover:-translate-y-1 hover:bg-brand-700 hover:shadow-xl"
      >
        <span className="font-display text-4xl sm:text-5xl">Start a new search</span>
        <span className="mt-3 text-white/85">Where you commute, your budget, how much space you need. About a minute.</span>
        <span className="mt-5 rounded-full bg-white px-6 py-2 font-semibold text-brand-700">Let&apos;s go →</span>
      </Link>
      <Link href="/searches" className="mt-5 rounded-full px-4 py-2 text-sm font-medium text-brand-700 hover:bg-brand-50">
        Or open a previous search →
      </Link>
    </div>
  );
}

export default function Home() {
  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-14">
      <section className="af-fade-up text-center">
        <HouseMark className="mx-auto size-16 drop-shadow-md" />
        <h1 className="mt-5 font-display text-6xl text-brand-700 sm:text-7xl">ApartmentFinder</h1>
        <p className="mx-auto mt-4 max-w-xl text-lg text-foreground/70">
          Short stay, real numbers. We rank Utah County rentals by what your whole stay will actually cost, and how far
          you&apos;ll drive.
        </p>
      </section>

      <ChoiceCards />
    </main>
  );
}
