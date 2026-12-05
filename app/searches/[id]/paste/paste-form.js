"use client";

import { useActionState } from "react";
import { pasteListing } from "./actions";

const box =
  "mt-1 block w-full rounded-xl border border-brand-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100";

export default function PasteForm({ searchId }) {
  const [state, action, pending] = useActionState(pasteListing, { ok: false, errors: {}, message: "", text: "", url: "" });
  const e = state.errors ?? {};

  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="search_id" value={searchId} />
      <label className="block text-sm font-medium text-foreground/75">
        The post
        <span className="block text-xs font-normal text-foreground/50">
          Open the post, select all of it (title, price, description), copy, and paste it here. Extra page clutter is fine.
        </span>
        <textarea
          name="text"
          required
          rows={12}
          defaultValue={state.text}
          placeholder={"2 bed 1 bath basement apartment in Orem\n$1,150/month, utilities $80 flat\nWasher/dryer, off-street parking, no pets\n6-month lease available…"}
          className={box}
        />
        {e.text && <span className="mt-1 block text-xs text-brand-700">{e.text}</span>}
      </label>
      <label className="block text-sm font-medium text-foreground/75">
        Link to the post <span className="font-normal text-foreground/50">(optional)</span>
        <input name="url" defaultValue={state.url} inputMode="url" placeholder="https://www.facebook.com/marketplace/item/…" className={box} />
        {e.url && <span className="mt-1 block text-xs text-brand-700">{e.url}</span>}
      </label>

      {state.message && <p className="rounded-xl bg-brand-50 p-3 text-sm text-brand-800">{state.message}</p>}

      <div className="flex flex-wrap items-center gap-3">
        <button
          disabled={pending}
          className="rounded-xl bg-brand-600 px-6 py-3 text-base font-semibold text-white shadow-sm hover:bg-brand-700 disabled:opacity-60"
        >
          {pending ? "Reading the post…" : "Add this listing"}
        </button>
        {pending && <span className="text-sm text-foreground/60">The AI is pulling out the rent, fees, and address. About 10 seconds.</span>}
      </div>
    </form>
  );
}
