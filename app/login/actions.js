"use server";

import { redirect } from "next/navigation";
import { authClient } from "@/lib/auth";

// Only send people back to a page on this site
const safeNext = (value) => {
  const s = String(value ?? "");
  return s.startsWith("/") && !s.startsWith("//") ? s : "/";
};

export async function logIn(prevState, formData) {
  const mode = formData.get("mode") === "signup" ? "signup" : "login";
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  const values = { email, name };

  const errors = {};
  if (!/^\S+@\S+\.\S+$/.test(email)) errors.email = "Enter your email address.";
  if (password.length < (mode === "signup" ? 8 : 1)) errors.password = mode === "signup" ? "At least 8 characters." : "Enter your password.";
  if (Object.keys(errors).length) return { errors, message: "", values };

  const supabase = await authClient();
  if (mode === "signup") {
    const { data, error } = await supabase.auth.signUp({ email, password, options: { data: { name: name || null } } });
    if (error) return { errors: {}, message: error.message, values };
    // Email confirmation turned on in Supabase: no session until they click the link
    if (!data.session) return { errors: {}, message: "Check your email for a link to finish signing up.", ok: true, values };
  } else {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      const message = /invalid login/i.test(error.message) ? "That email and password don't match." : error.message;
      return { errors: {}, message, values };
    }
  }
  redirect(safeNext(formData.get("next")));
}

export async function logOut() {
  const supabase = await authClient();
  await supabase.auth.signOut();
  redirect("/login");
}
