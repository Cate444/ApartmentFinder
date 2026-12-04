// Logins (Supabase Auth, email + password).
//
//   authClient()     Supabase client that reads/writes the login cookies (only for auth calls)
//   currentUser()    { id, email, name } of the signed-in user (our users row), or null
//   currentUserId()  the same id, or sends you to /login
//
// Data still goes through the service-key client in lib/supabase.js; every query filters on the
// user id from here. Supabase Auth only proves who you are.
import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { db } from "@/lib/supabase";
import { DEFAULT_USER_ID } from "@/lib/constants";

// AUTH_BYPASS=true (env var): no logins; everyone is the original built-in user and shares its data.
// For quick in-person testing only: anyone with the link can use the app, including AI overviews.
export const AUTH_BYPASS = process.env.AUTH_BYPASS === "true";

export async function authClient() {
  const store = await cookies();
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          for (const { name, value, options } of list) store.set(name, value, options);
        } catch {
          // Server Components can't set cookies; proxy.js refreshes the session instead
        }
      },
    },
  });
}

// Once per request (React cache): verify the login, then find or create our users row
export const currentUser = cache(async () => {
  // Request time only: checking the login compares the token's expiry with the clock, which
  // Next won't allow while prerendering
  await connection();
  if (AUTH_BYPASS) {
    const { data } = await db().from("users").select("id, email, name").eq("id", DEFAULT_USER_ID).single();
    return data;
  }
  const supabase = await authClient();
  const { data } = await supabase.auth.getClaims(); // verifies the token's signature
  const claims = data?.claims;
  if (!claims?.sub) return null;

  const { data: found, error } = await db().from("users").select("id, email, name").eq("auth_id", claims.sub).maybeSingle();
  if (error) throw new Error(error.message);
  if (found) return found;

  const email = claims.email ?? null;
  const { data: made, error: insertError } = await db()
    .from("users")
    .upsert({ auth_id: claims.sub, email, name: claims.user_metadata?.name || email?.split("@")[0] || "New user" }, { onConflict: "auth_id" })
    .select("id, email, name")
    .single();
  if (insertError) throw new Error(insertError.message);
  return made;
});

export async function currentUserId() {
  const user = await currentUser();
  if (!user) redirect("/login");
  return user.id;
}
