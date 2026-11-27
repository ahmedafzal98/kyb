import type { ReactNode } from "react";

/** The content width (about 1200px, like the mockups). */
export function Page({ children }: { children: ReactNode }) {
  return <div className="mx-auto w-full max-w-[1200px] px-4 py-8 sm:px-6">{children}</div>;
}
