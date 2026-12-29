import type { APIRoute } from "astro";
import {llmsConfig} from "@/config";
import {liveLlms} from "@utils/live-llms";
import {discoveryHeaders} from "@utils/public-discovery";
export const prerender=false;
export const GET: APIRoute=async ({site})=>{
 if(!llmsConfig.enable||!llmsConfig.generateFull)return new Response(null,{status:404,headers:discoveryHeaders});
 try{return new Response(await liveLlms(site,true),{headers:{...discoveryHeaders,"Content-Type":"text/markdown; charset=utf-8"}})}
 catch{return new Response("Article service unavailable",{status:503,headers:discoveryHeaders})}
};
