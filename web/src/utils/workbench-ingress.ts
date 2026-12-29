/** Exact opt-in public pair; no origin is derived from forwarding headers.
 * Production ingress must be the isolated HTTP upstream behind the HTTPS
 * virtual host (published only to loopback, not exposed to public clients).
 * The endpoint is deliberately credential-free and returns public fixtures
 * with a request-scoped projected appearance, not authenticated data.
 */
export const PUBLIC_WORKBENCH_FRONT = "https://blog.eysnter.cn";
export const PUBLIC_WORKBENCH_PARENT = "https://admin.eysnter.cn";
export const LOCAL_WORKBENCH_PARENTS = new Set(["http://127.0.0.1:15173", "http://localhost:15173"]);
const localAddress = /^(?:127\.0\.0\.1|::1|::ffff:127\.0\.0\.1)$/;
const localHost = /^(127\.0\.0\.1|localhost)(?::([0-9]{1,5}))?$/;
const blockedHeaders = ["forwarded", "x-forwarded-for", "x-forwarded-host", "authorization", "cookie"] as const;

export function workbenchIngress(request: Request, url: URL, address: string, env: Readonly<Record<string, string | undefined>>, kind: "preview" | "broker"): { frontOrigin: string; parentOrigin: string } | null {
 if (!localAddress.test(address) || url.search || blockedHeaders.some(name => request.headers.has(name))) return null;
 const host = request.headers.get("host") || "";
 const origin = request.headers.get("origin") || "";
 // The local launcher also configures a public origin for chat and OAuth.
 // Treat only the exact loopback front/parent pair as local configuration;
 // malformed or mixed local/production configuration still fails closed.
 const explicitLocal = env.BLOG_PUBLIC_ORIGIN?.match(/^http:\/\/(127\.0\.0\.1|localhost):13471$/);
 if (explicitLocal) {
  const alias = explicitLocal[1];
  const frontOrigin = "http://" + alias + ":13471";
  const parentOrigin = "http://" + alias + ":15173";
  if (env.BLOG_WORKBENCH_PARENT_ORIGIN && env.BLOG_WORKBENCH_PARENT_ORIGIN !== parentOrigin) return null;
  // Astro's standalone server may normalize the URL host to localhost when
  // allowedDomains is unset; the raw Host still identifies the exact request.
  // Keep the configured alias and port pinned in Host and accept only that
  // known URL fallback, never an arbitrary host or a forwarded header.
  if (url.protocol !== "http:" || (url.hostname !== alias && url.hostname !== "localhost") || host !== alias + ":" + url.port) return null;
  if (kind === "preview") {
   if (url.port !== "13471" || origin !== parentOrigin) return null;
  } else if (!["13471", "13513"].includes(url.port) || (origin && origin !== parentOrigin)) return null;
  return {frontOrigin, parentOrigin};
 }
 if (env.BLOG_PUBLIC_ORIGIN || env.BLOG_WORKBENCH_PARENT_ORIGIN) {
  if (env.BLOG_PUBLIC_ORIGIN !== PUBLIC_WORKBENCH_FRONT ||
      env.BLOG_WORKBENCH_PARENT_ORIGIN !== PUBLIC_WORKBENCH_PARENT ||
      host !== "blog.eysnter.cn") return null;
  if (kind === "preview" && origin !== PUBLIC_WORKBENCH_PARENT) return null;
  if (kind === "broker" && origin && origin !== PUBLIC_WORKBENCH_PARENT) return null;
  // Deployed host-network upstream is explicitly loopback-only; never trust XFF.
  return {frontOrigin: PUBLIC_WORKBENCH_FRONT, parentOrigin: PUBLIC_WORKBENCH_PARENT};
 }
 const match = host.match(localHost);
 if (!match || url.protocol !== "http:" ||
     !/^(?:127\.0\.0\.1|localhost)$/.test(url.hostname)) return null;
 const parentOrigin = "http://" + match[1] + ":15173";
 if (kind === "preview") {
  if (!LOCAL_WORKBENCH_PARENTS.has(origin)) return null;
  return {frontOrigin: "http://" + match[1] + ":13471", parentOrigin: origin};
 }
 if (!["13471", "13513"].includes(match[2] || "") || !["13471", "13513"].includes(url.port)) return null;
 return {frontOrigin: "http://" + match[1] + ":13471", parentOrigin};
}
