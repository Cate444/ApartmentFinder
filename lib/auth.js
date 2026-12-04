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
import { createServerClient } from "@supabase/ssr";
import { db } from "@/lib/supabase";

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
