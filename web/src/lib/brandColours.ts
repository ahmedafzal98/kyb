import "server-only";

import { readFileSync } from "node:fs";
import { join } from "node:path";

/** A brand colour from globals.css, for places CSS cannot reach: the browser's theme colour,
 * the web app manifest and the link-preview image. The colours stay defined once. Read on
 * the server when pages are built. */
export function cssColour(name: string): string {
  const css = readFileSync(join(process.cwd(), "src/app/globals.css"), "utf8");
  const match = new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})\\b`).exec(css);
  if (!match) throw new Error(`--${name} is not defined in globals.css`);
  return match[1].toUpperCase();
}
