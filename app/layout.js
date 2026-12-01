import { Geist, Geist_Mono, DM_Serif_Display } from "next/font/google";
import Link from "next/link";
import "./globals.css";
import HouseMark from "./_components/house-mark";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const displaySerif = DM_Serif_Display({
  variable: "--font-display-serif",
  weight: "400",
  subsets: ["latin"],
});

export const metadata = {
  title: "ApartmentFinder",
  description: "Find mid-term housing and see the true cost of your stay",
};

const NAV = [
  ["/searches/new", "New search"],
  ["/searches", "Previous searches"],
  ["/shortlist", "⭐ Shortlist"],
  ["/vendors", "Call sheet"],
];

export default function RootLayout({ children }) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} ${displaySerif.variable} h-full antialiased`}
    >
      <body className="brand-backdrop flex min-h-full flex-col font-sans">
        <header className="sticky top-0 z-20 border-b border-brand-100 bg-white/85 backdrop-blur">
          <div className="mx-auto flex w-full max-w-5xl items-center gap-6 px-4 py-3">
            <Link href="/" className="flex items-center gap-2">
              <HouseMark />
              <span className="font-display text-2xl text-brand-700">ApartmentFinder</span>
            </Link>
            <nav className="ml-auto flex flex-wrap gap-1 text-sm">
              {NAV.map(([href, label]) => (
                <Link
                  key={href}
                  href={href}
                  className="rounded-full px-3 py-1.5 font-medium text-foreground/75 transition-colors hover:bg-brand-50 hover:text-brand-700"
                >
                  {label}
                </Link>
              ))}
            </nav>
          </div>
        </header>
        <div className="flex-1">{children}</div>
        <footer className="border-t border-brand-100 py-6 text-center text-xs text-foreground/50">
          ApartmentFinder · CS 452 · listings from Craigslist and Rentler, Utah County
        </footer>
      </body>
    </html>
  );
}
