import { Suspense } from "react";
import HouseMark from "@/app/_components/house-mark";
import LoginForm from "./login-form";

export const metadata = { title: "Log in · ApartmentFinder" };

async function Form({ searchParams }) {
  const sp = await searchParams;
  return <LoginForm next={typeof sp.next === "string" ? sp.next : "/"} />;
}

export default function LoginPage({ searchParams }) {
  return (
    <main className="mx-auto w-full max-w-md px-4 py-14">
      <div className="text-center">
        <div className="inline-block">
          <HouseMark />
        </div>
        <h1 className="mt-3 font-display text-4xl text-brand-800">Find a place for a short stay</h1>
        <p className="mt-2 text-sm text-foreground/60">
          Utah County rentals, ranked by what a 3–6 month stay really costs: rent, short-lease fees, utilities, and move-in fees.
        </p>
      </div>
      <div className="mt-8">
        <Suspense>
          <Form searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  );
}
