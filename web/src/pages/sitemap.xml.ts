import type { APIRoute } from "astro";
import { canonicalSiteRoot, discoveryPosts, publicSitemap, discoveryHeaders } from "@utils/public-discovery";
export const prerender=false;
export const GET: APIRoute=async ({site})=>{
 try{return new Response(publicSitemap(await discoveryPosts(),canonicalSiteRoot(site)),{headers:{...discoveryHeaders,"Content-Type":"application/xml; charset=utf-8"}})}
 catch{return new Response("Article service unavailable",{status:503,headers:discoveryHeaders})}
};
