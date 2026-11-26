import type { ReactNode } from "react";

/** A gentle fade and slide in when the page loads. Plain CSS: the content is visible
 * without JavaScript and when printed, and "reduce motion" turns the animation off. */
export function Reveal({ children, delay = 0 }: { children: ReactNode; delay?: number }) {
  return (
    <div className="animate-in fade-in-0 slide-in-from-bottom-2 duration-500 fill-mode-both print:animate-none"
      style={delay ? { animationDelay: `${delay}s` } : undefined}>
      {children}
    </div>
  );
}
