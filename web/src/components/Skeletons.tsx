function Block({ className }: { className: string }) {
  return <div className={`animate-pulse rounded-lg bg-muted ${className}`} />;
}

/** The shape of a report while it is being built. */
export function ReportSkeleton() {
  return (
    <div aria-hidden="true" className="mt-6 space-y-6">
      <div className="rounded-2xl border bg-card p-6">
        <Block className="h-4 w-40" />
        <Block className="mt-3 h-8 w-2/3" />
        <div className="mt-6 grid gap-6 md:grid-cols-[1fr_14rem]">
          <div className="space-y-3"><Block className="h-9 w-36 rounded-full" /><Block className="h-24 w-full" /><Block className="h-4 w-5/6" /></div>
          <Block className="h-32 w-full rounded-full" />
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => <Block key={i} className="h-20 w-full rounded-xl" />)}
      </div>
    </div>
  );
}

export function SearchSkeleton() {
  return (
    <div role="status" aria-live="polite">
      <p className="sr-only">Searching…</p>
      <div aria-hidden="true" className="grid gap-3">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="rounded-xl border bg-card p-4">
            <Block className="h-5 w-1/2" /><Block className="mt-2 h-4 w-1/3" /><Block className="mt-2 h-4 w-2/3" />
          </div>
        ))}
      </div>
    </div>
  );
}
