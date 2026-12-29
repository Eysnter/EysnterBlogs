import type {APIRoute} from "astro";
import {publicOrigin} from "@utils/sections";
import {commentAuthHeaders,reply} from "@utils/comment-auth-proxy";
export const prerender=false;
export const GET:APIRoute=async({request})=>{
 const auth=commentAuthHeaders(request,true);if(auth instanceof Response)return auth;
 try{
  const upstream=await fetch(publicOrigin+"comments/identity",{headers:auth,cache:"no-store",redirect:"error",signal:AbortSignal.timeout(8000)});
  return new Response(await upstream.text(),{status:upstream.status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"private, no-store"}});
 }catch{return reply("账号验证暂时不可用",503)}
};
