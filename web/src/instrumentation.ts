/** Runs once when the server starts. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  // Imported here so the Node.js-only check never reaches the Edge runtime
  const { refuseToStartWithoutConfig } = await import("@/lib/startupCheck");
  refuseToStartWithoutConfig();
}
