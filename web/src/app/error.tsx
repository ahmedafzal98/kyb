"use client";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <div role="alert" className="mx-auto w-full max-w-[1200px] px-4 sm:px-6 py-8">
      <h1 className="text-2xl font-bold text-slate-900">Something went wrong</h1>
      <p className="mt-2 text-slate-800">The page could not be shown. Please try again.</p>
      <button type="button" onClick={reset} className="mt-4 rounded-lg bg-slate-900 px-4 py-2 font-semibold text-white">
        Try again
      </button>
    </div>
  );
}
