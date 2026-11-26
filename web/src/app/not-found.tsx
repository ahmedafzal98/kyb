import Link from "next/link";

export default function NotFound() {
  return (
    <div>
      <h1 className="text-2xl font-bold text-slate-900">Page not found</h1>
      <p className="mt-2">
        <Link href="/" className="underline">Search for a company</Link>
      </p>
    </div>
  );
}
