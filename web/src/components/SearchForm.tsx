/** A plain HTML form: it works without JavaScript and with the keyboard. */
export function SearchForm({ defaultValue = "", large = false }: { defaultValue?: string; large?: boolean }) {
  return (
    <form action="/search" method="get" role="search" className="flex w-full flex-col gap-2 sm:flex-row">
      <label htmlFor="q" className="sr-only">
        Company name or number
      </label>
      <input
        id="q"
        name="q"
        type="search"
        required
        minLength={2}
        maxLength={100}
        defaultValue={defaultValue}
        placeholder="Company name or number"
        autoComplete="off"
        className={`w-full rounded-lg border border-slate-400 bg-white px-4 text-slate-900 placeholder:text-slate-500 ${
          large ? "py-4 text-xl" : "py-2.5 text-base"
        }`}
      />
      <button
        type="submit"
        className={`rounded-lg bg-slate-900 px-6 font-semibold text-white hover:bg-slate-700 ${large ? "py-4 text-xl" : "py-2.5"}`}
      >
        Search
      </button>
    </form>
  );
}
