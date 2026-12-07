/** Security headers for every page and route, added in next.config.ts.
 *
 * Why 'unsafe-inline' for scripts: this site uses Partial Prerendering (cacheComponents), so
 * page shells are built ahead of time, before any request exists. A nonce must be new for each
 * request, so Next.js cannot put one on the inline scripts it adds to a prebuilt shell (its
 * CSP guide says nonces are incompatible with PPR). Those inline scripts carry the page's data
 * for React; blocking them breaks every page. Everything else is limited to this website,
 * except Cloudflare Web Analytics: its script, and the address that script reports to.
 *
 * Why 'unsafe-inline' for styles: React writes style="..." attributes (animation delays, the
 * ownership chart's colours, the people bar's widths), and the Radix menus and popovers add
 * a <style> element when they open (to lock scrolling). Neither can carry a nonce. Inline
 * styles cannot run code. */
export function contentSecurityPolicy(dev: boolean, production = !dev): string {
  const directives: [string, ...string[]][] = [
    ["default-src", "'self'"],
    // 'unsafe-eval' only in development: React uses eval there for readable error stacks
    ["script-src", "'self'", "'unsafe-inline'", "https://static.cloudflareinsights.com", ...(dev ? ["'unsafe-eval'"] : [])],
    ["style-src", "'self'", "'unsafe-inline'"],
    // next/font serves the fonts from this website, so no other origin is needed
    ["font-src", "'self'"],
    ["img-src", "'self'", "data:", "blob:"],
    // Development reloads pages over a WebSocket
    ["connect-src", "'self'", "https://cloudflareinsights.com", ...(dev ? ["ws:", "wss:"] : [])],
    ["object-src", "'none'"],
    ["base-uri", "'self'"],
    ["form-action", "'self'"],
    ["frame-ancestors", "'none'"],
    ...(production ? [["upgrade-insecure-requests"] as [string]] : []),
  ];
  return directives.map((d) => d.join(" ")).join("; ");
}

export function securityHeaders(dev: boolean, production = !dev): { key: string; value: string }[] {
  return [
    { key: "Content-Security-Policy", value: contentSecurityPolicy(dev, production) },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "X-Content-Type-Options", value: "nosniff" },
    // For browsers that do not read frame-ancestors
    { key: "X-Frame-Options", value: "DENY" },
    { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  ];
}
