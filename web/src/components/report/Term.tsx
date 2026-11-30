"use client";

import { CircleHelp } from "lucide-react";

import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { GLOSSARY, type GlossaryKey } from "@/lib/glossary";

/** A "?" next to a term. It opens on click, tap or Enter, so it works on phones and keyboards;
 * an invisible 44px area around the icon makes it easy to tap. */
export function Term({ id, children }: { id: GlossaryKey; children?: React.ReactNode }) {
  const entry = GLOSSARY[id];
  return (
    <span className="inline-flex items-center gap-0.5">
      {children ?? entry.term}
      <Popover>
        <PopoverTrigger
          aria-label={`What does “${entry.term}” mean?`}
          className="relative inline-flex size-5 items-center justify-center rounded-full text-muted-foreground before:absolute before:-inset-3 before:content-[''] hover:text-link"
        >
          <CircleHelp aria-hidden="true" className="size-4" />
        </PopoverTrigger>
        <PopoverContent className="w-72 text-sm leading-relaxed">
          <p className="font-semibold text-foreground">{entry.term}</p>
          <p className="mt-1 text-muted-foreground">{entry.text}</p>
        </PopoverContent>
      </Popover>
    </span>
  );
}
