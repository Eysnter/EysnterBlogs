import type { APIRoute } from "astro";
import { canonicalSiteRoot, discoveryHeaders } from "@utils/public-discovery";
import { escapeXml } from "@utils/feed";
export const prerender=false;
export const GET: APIRoute=({site})=>new Response('<?xml version="1.0" encoding="UTF-8"?><sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><sitemap><loc>'+escapeXml(new URL("sitemap.xml",canonicalSiteRoot(site)).href)+'</loc></sitemap></sitemapindex>',{headers:{...discoveryHeaders,"Content-Type":"application/xml; charset=utf-8"}});
