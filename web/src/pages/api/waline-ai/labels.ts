import type { APIRoute } from "astro";
import { publicOrigin } from "@utils/sections";
import { validWalinePagePath } from "@utils/waline-managed";
export const prerender=false;
export const GET: APIRoute=async ({url})=>{
 const path=url.searchParams.get("path")||"";
 const headers={"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"};
 if(!validWalinePagePath(path))return new Response(JSON.stringify({items:[]}),{status:400,headers});
 try {
  const response=await fetch(publicOrigin+"waline-ai/labels?path="+encodeURIComponent(path),{redirect:"error",cache:"no-store",signal:AbortSignal.timeout(3000)});
  if(!response.ok)throw new Error("unavailable");
  const value=await response.json();
  if(!value||!Array.isArray(value.items))throw new Error("bad response");
  return new Response(JSON.stringify({items:value.items.slice(0,100)}),{headers});
 } catch {return new Response(JSON.stringify({items:[]}),{headers});}
};
