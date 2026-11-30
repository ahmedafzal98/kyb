"use client";

import { useEffect, useRef } from "react";

import { HONEYPOT_FIELD, type BotFields } from "@/lib/botCheck";

/** The hidden field and the time since the form appeared, for src/lib/botCheck.ts.
 * Put `honeypot` inside the form; call `fields()` when sending. */
export function useBotCheck() {
  const input = useRef<HTMLInputElement>(null);
  const shownAt = useRef<number | null>(null);
  useEffect(() => { shownAt.current = Date.now(); }, []);

  const honeypot = (
    // Off screen and hidden from screen readers and the keyboard; only bots fill it in
    <div aria-hidden="true" className="absolute -left-[10000px] top-auto size-px overflow-hidden" data-honeypot>
      <label>Website
        <input ref={input} type="text" name={HONEYPOT_FIELD} tabIndex={-1} autoComplete="off" defaultValue="" />
      </label>
    </div>
  );
  const fields = (): BotFields => ({
    [HONEYPOT_FIELD]: input.current?.value ?? "",
    elapsed_ms: shownAt.current === null ? 0 : Date.now() - shownAt.current,
  });
  return { honeypot, fields };
}
