"use client";

import { Menu } from "lucide-react";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense } from "react";

import { Logo } from "./Logo";
import { cn } from "@/lib/utils";
import { SearchBox } from "./SearchBox";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

export const HOME_LINKS = [
  ["quiz", "Spot the red flag"], ["examples", "Examples"], ["checks", "What we check"], ["faq", "Questions"],
] as const;

/** The Midnight header band. On the home page it is see-through, so the hero's grid and glow
 * run behind it. */
const BAND = "on-dark z-30 text-white print:bg-white print:text-black";

function BarSearch() {
  // On the search page the field keeps the words that were searched for
  const params = useSearchParams();
  return <SearchBox size="bar" defaultValue={params.get("q") ?? ""} />;
}

/** The bar while the page address is being read: the logo only. */
export function AppBarShell() {
  return (
    <header className={cn(BAND, "relative bg-midnight")}>
      <div className="mx-auto flex min-h-16 max-w-[1200px] items-center gap-4 px-4 sm:px-8"><Logo /></div>
    </header>
  );
}

/** The same bar on every page: links to the home page sections on the home page, and a
 * search field on the search and report pages. */
export function AppBar() {
  const home = usePathname() === "/";
  return (
    <header className={cn(BAND, home ? "absolute inset-x-0 top-0 bg-transparent" : "relative bg-midnight")} data-home-band={home || undefined}>
      <div className="mx-auto flex min-h-16 max-w-[1200px] items-center gap-4 px-4 py-1 sm:px-8">
        <Logo compactOnPhones={!home} />
        {home ? (
          <>
            <nav aria-label="On this page" className="ml-auto hidden md:block">
              <ul className="flex gap-1">
                {HOME_LINKS.map(([id, label]) => (
                  <li key={id}>
                    <a href={`#${id}`} className="flex min-h-11 items-center whitespace-nowrap rounded-lg px-3 text-sm font-medium text-on-dark-soft transition-colors hover:text-white">
                      {label}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
            <div className="ml-auto md:hidden">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon-lg" className="size-11 text-white hover:bg-white/10 hover:text-white" aria-label="Open menu"><Menu aria-hidden="true" /></Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {HOME_LINKS.map(([id, label]) => (
                    <DropdownMenuItem key={id} asChild className="min-h-11"><a href={`#${id}`}>{label}</a></DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </>
        ) : (
          <div className="min-w-0 flex-1 sm:max-w-xl print:hidden">
            <Suspense fallback={<SearchBox size="bar" />}><BarSearch /></Suspense>
          </div>
        )}
      </div>
    </header>
  );
}
