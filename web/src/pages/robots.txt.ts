import type { APIRoute } from "astro";
import { canonicalSiteRoot, discoveryHeaders } from "@utils/public-discovery";
export const prerender=false;
export const GET: APIRoute=({site})=>new Response("User-agent: *\nDisallow: /_astro/\nDisallow: /api/\nDisallow: /_appearance-preview\nSitemap: "+new URL("sitemap.xml",canonicalSiteRoot(site)).href+"\n",{headers:{...discoveryHeaders,"Content-Type":"text/plain; charset=utf-8"}});
