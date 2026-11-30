"use client";

import { useEffect, useRef, type HTMLAttributes } from "react";

/** True when the visitor asked their system to reduce motion. */
export function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function"
    && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Marks an element that starts below the screen data-inview="false" after the page
 * hydrates, and "true" once it scrolls into view. CSS in globals.css does the animating.
 * Nothing is set under "reduce motion", without IntersectionObserver, or for an element
 * already on screen, so the page is complete without JavaScript, in print, and never
 * flickers: what someone is already reading never moves. */
export function InView({ children, ...rest }: HTMLAttributes<HTMLDivElement>) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined" || prefersReducedMotion()) return;
    if (el.getBoundingClientRect().top < window.innerHeight) return;
    el.dataset.inview = "false";
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      el.dataset.inview = "true";
      observer.disconnect();
    }, { rootMargin: "0px 0px -8% 0px" });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return <div ref={ref} {...rest}>{children}</div>;
}
