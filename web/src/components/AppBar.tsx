"use client";

import { Menu } from "lucide-react";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense } from "react";

import { Logo } from "./Logo";
import { SearchBox } from "./SearchBox";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

export const HOME_LINKS = [
  ["how-it-works", "How it works"], ["what-we-check", "What we check"], ["data-sources", "Data sources"],
] as const;

function BarSearch() {
  // On the search page the field keeps the words that were searched for
  const params = useSearchParams();
  return <SearchBox size="bar" defaultValue={params.get("q") ?? ""} />;
}

/** The bar while the page address is being read: the logo only. */
export function AppBarShell() {
  return (
    <header className="border-b bg-card">
      <div className="mx-auto flex min-h-16 max-w-[1200px] items-center gap-4 px-4 sm:px-6"><Logo /></div>
    </header>
  );
}

/** The same bar on every page: links to the home page sections on the home page, and a
 * search field on the search and report pages. */
export function AppBar() {
  const home = usePathname() === "/";
  return (
    <header className="border-b bg-card">
      <div className="mx-auto flex min-h-16 max-w-[1200px] items-center gap-4 px-4 sm:px-6">
        <Logo compactOnPhones={!home} />
        {home ? (
          <>
            <nav aria-label="On this page" className="ml-auto hidden sm:block">
              <ul className="flex gap-1">
                {HOME_LINKS.map(([id, label]) => (
                  <li key={id}>
                    <a href={`#${id}`} className="flex min-h-11 items-center whitespace-nowrap rounded-lg px-3 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground">
                      {label}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
            <div className="ml-auto sm:hidden">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon-lg" className="size-11" aria-label="Open menu"><Menu aria-hidden="true" /></Button>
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
