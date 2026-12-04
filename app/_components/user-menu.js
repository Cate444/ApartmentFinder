import Link from "next/link";
import { connection } from "next/server";
import { currentUser, AUTH_BYPASS } from "@/lib/auth";
import { logOut } from "@/app/login/actions";

const NAV = [
  ["/searches/new", "New search"],
  ["/searches", "Previous searches"],
  ["/shortlist", "⭐ Shortlist"],
  ["/vendors", "Call sheet"],
];

// The header's right side: the nav and who's logged in. Nothing when logged out (the login page).
export default async function UserMenu() {
  await connection();
  const user = await currentUser();
  if (!user) return null;
  return (
    <nav className="ml-auto flex flex-wrap items-center gap-1 text-sm">
      {NAV.map(([href, label]) => (
        <Link
          key={href}
          href={href}
          className="rounded-full px-3 py-1.5 font-medium text-foreground/75 transition-colors hover:bg-brand-50 hover:text-brand-700"
        >
          {label}
        </Link>
      ))}
      {!AUTH_BYPASS && (
        <form action={logOut} className="ml-2 flex items-center gap-2 border-l border-brand-100 pl-3">
          <span className="hidden text-xs text-foreground/55 sm:inline">{user.name}</span>
          <button className="rounded-full px-2.5 py-1 text-xs font-medium text-foreground/60 hover:bg-brand-50 hover:text-brand-700">
            Log out
          </button>
        </form>
      )}
    </nav>
  );
}
