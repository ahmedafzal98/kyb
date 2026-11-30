import { missingProductionConfig } from "@/lib/config";

/** Node.js only (imported by src/instrumentation.ts). In production, stop the server before
 * it serves anything if a required setting is missing. Throwing is not enough: Next.js logs
 * the error and keeps serving every page as a 500. */
export function refuseToStartWithoutConfig(): void {
  const missing = missingProductionConfig();
  if (!missing.length) return;
  console.error(`KYB_ENV=production but these are not set: ${missing.join(", ")}. See web/.env.example.`);
  process.exit(1);
}
