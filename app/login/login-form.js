"use client";

import { useActionState, useState } from "react";
import { logIn } from "./actions";

const box =
  "mt-1 block w-full rounded-xl border border-brand-200 bg-white px-3 py-2 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100";
const label = "block text-sm font-medium text-foreground/75";

export default function LoginForm({ next }) {
  const [mode, setMode] = useState("login");
  const [state, action, pending] = useActionState(logIn, { errors: {}, message: "", values: {} });
  const e = state.errors ?? {};
  const signup = mode === "signup";

  return (
    <div className="rounded-3xl border border-brand-100 bg-white p-7 shadow-sm">
      <div className="flex gap-1 rounded-full bg-brand-50 p-1 text-sm">
        {[
          ["login", "Log in"],
          ["signup", "Create account"],
        ].map(([value, text]) => (
          <button
            key={value}
            type="button"
            onClick={() => setMode(value)}
            className={`flex-1 rounded-full px-3 py-1.5 font-medium transition ${
              mode === value ? "bg-white text-brand-700 shadow-sm" : "text-foreground/60 hover:text-brand-700"
            }`}
          >
            {text}
          </button>
        ))}
      </div>

      <form action={action} className="mt-5 space-y-4">
        <input type="hidden" name="mode" value={mode} />
        <input type="hidden" name="next" value={next ?? "/"} />
        {signup && (
          <label className={label}>
            Your first name <span className="font-normal text-foreground/45">(optional)</span>
            <input name="name" autoComplete="given-name" defaultValue={state.values?.name ?? ""} className={box} />
          </label>
        )}
        <label className={label}>
          Email
          <input name="email" type="email" autoComplete="email" required defaultValue={state.values?.email ?? ""} className={box} />
          {e.email && <span className="mt-1 block text-xs text-brand-700">{e.email}</span>}
        </label>
        <label className={label}>
          Password
          <input
            name="password"
            type="password"
            autoComplete={signup ? "new-password" : "current-password"}
            required
            minLength={signup ? 8 : undefined}
            className={box}
          />
          {e.password && <span className="mt-1 block text-xs text-brand-700">{e.password}</span>}
        </label>
        <button
          disabled={pending}
          className="w-full rounded-xl bg-brand-600 px-4 py-2.5 font-semibold text-white shadow-sm hover:bg-brand-700 disabled:opacity-60"
        >
          {pending ? "One moment…" : signup ? "Create account" : "Log in"}
        </button>
        {state.message && (
          <p className={`text-center text-sm ${state.ok ? "text-green-700" : "text-brand-700"}`}>{state.message}</p>
        )}
      </form>
    </div>
  );
}
