import { existsSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { findInFiles, publicEnvUses } from "../scripts/check-bundle.mjs";
import { SlidingWindowLimiter, visitorKey } from "@/lib/rateLimit";

describe("the API key stays on the server", () => {
  it("no source file uses a NEXT_PUBLIC_ variable", () => {
    expect(publicEnvUses("src")).toEqual([]);
  });

  it("the key is only read in server-only modules", () => {
    for (const file of ["src/lib/config.ts", "src/lib/kyb.ts", "src/lib/rateLimit.ts"]) {
      expect(readFileSync(file, "utf8")).toMatch(/^import "server-only";/);
    }
  });

  it("the bundle check finds a key when it is there", () => {
    const dir = mkdtempSync(join(tmpdir(), "bundle-"));
    mkdirSync(join(dir, "chunks"));
    writeFileSync(join(dir, "chunks", "a.js"), "const x = 'kyb_secret_value';");
    writeFileSync(join(dir, "b.js"), "nothing here");
    expect(findInFiles(dir, "kyb_secret_value")).toEqual([join(dir, "chunks", "a.js")]);
  });

  // Run after a build made with this key: KYB_BUNDLE_KEY=<key> npx vitest run
  const key = process.env.KYB_BUNDLE_KEY;
  it.skipIf(!key || !existsSync(".next/static"))("the built client bundle does not contain the key", () => {
    expect(findInFiles(".next/static", key!)).toEqual([]);
  });

  it("the env files are ignored by git, the example is not", () => {
    const ignore = readFileSync(".gitignore", "utf8");
    expect(ignore).toMatch(/^\.env\*$/m);
    expect(ignore).toMatch(/^!\.env\.example$/m);
  });
});

describe("per-visitor limit", () => {
  it("allows the limit, then says how long to wait, per visitor", () => {
    let now = 0;
    const limiter = new SlidingWindowLimiter(2, 60_000, () => now);
    expect([limiter.take("a"), limiter.take("a"), limiter.take("a")]).toEqual([0, 0, 60]);
    expect(limiter.take("b")).toBe(0);
    now = 30_000;
    expect(limiter.take("a")).toBe(30);
    now = 60_001;
    expect(limiter.take("a")).toBe(0);
  });

  it("trusts X-Forwarded-For only behind a proxy", () => {
    const h = new Headers({ "x-forwarded-for": "203.0.113.9, 10.0.0.1" });
    expect(visitorKey(h, true)).toBe("203.0.113.9");
    expect(visitorKey(h, false)).toBe("all-visitors");
    expect(visitorKey(new Headers(), true)).toBe("all-visitors");
  });
});
