import type { APIRoute } from "astro";
import { validCommentOrigin } from "@utils/comment-auth-proxy";
import { walineAuth, walineProxyPath, walineUpstream } from "@utils/waline-managed";
import {walineOAuthPath,walineOAuthQuery,walineOAuthGateway,walineOAuthPublicOrigin,walineOAuthExternalRedirect,walineOAuthLocalRedirect,walineOAuthRequestCookie,walineOAuthResponseCookies} from "@utils/waline-oauth-proxy";
export const prerender=false;
const reply=(message:string,status:number)=>new Response(JSON.stringify({errno:status,errmsg:message}),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"}});
const SAFE_METHODS=new Set(["GET","HEAD","POST","PUT","PATCH","DELETE"]);
const LIMIT=524288;
async function boundedBody(request:Request):Promise<Uint8Array|null>{
 if(Number(request.headers.get("content-length")||0)>LIMIT)return null;
 const reader=request.body?.getReader();if(!reader)return new Uint8Array();
 const chunks:Uint8Array[]=[];let size=0;
 try{
  while(true){const {done,value}=await reader.read();if(done)break;if(value){size+=value.byteLength;if(size>LIMIT){await reader.cancel();return null;}chunks.push(value);}}
  const bytes=new Uint8Array(size);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.byteLength;}return bytes;
 }finally{reader.releaseLock();}
}
export const ALL: APIRoute=async ({request,url,params,clientAddress})=>{
 const path=walineProxyPath(params.path);
 const origin=walineUpstream();
 if(!origin)return reply("Waline 评论服务尚未配置",503);
 if(!path)return reply("Not found",404);
 const method=request.method.toUpperCase(), read=method==="GET"||method==="HEAD";
 const oauth=walineOAuthPath(path),gateway=oauth?walineOAuthGateway():null,oauthPublic=oauth?walineOAuthPublicOrigin():null;
 if(oauth&&(!gateway||!oauthPublic))return reply("第三方登录暂不可用",503);
 const oauthMode=oauth&&oauthPublic?walineOAuthQuery(url,path,oauthPublic):null;
 if(oauth&&!oauthMode)return reply("无效的 OAuth 请求",400);
 if(oauth&&(path==="/api/oauth"?method!=="GET":method!=="POST"))return reply("Method not allowed",405);
 if(["token","access_token","refresh_token"].some(key=>url.searchParams.has(key))||!oauth&&url.searchParams.has("state"))return reply("禁止 URL 携带登录凭据",400);
 if(!SAFE_METHODS.has(method)||(!path.startsWith("/api/")&&!read))return reply("Method not allowed",405);
 const source=request.headers.get("origin");
 const fetchSite=request.headers.get("sec-fetch-site");
 if(oauthMode==="start"&&fetchSite!==null&&fetchSite!=="same-origin"&&fetchSite!=="none")return reply("登录请求来源不受信任",403);
 if(oauthMode==="consume"&&source!==oauthPublic)return reply("登录请求来源不受信任",403);
 if(!read&&(!source||!validCommentOrigin(source,new URL(request.url),request.headers.get("host"),process.env.BLOG_PUBLIC_ORIGIN||"https://blog.eysnter.cn")||(fetchSite!==null&&fetchSite!=="same-origin"&&fetchSite!=="none")))return reply("评论请求来源不受信任",403);
 const rawAuth=request.headers.get("authorization");
 const auth=walineAuth(rawAuth);
 if(rawAuth&&(!auth||oauth))return reply("无效的 Waline 会话",401);
 const headers=new Headers();
 for(const name of ["accept","content-type","user-agent"]){
  const value=request.headers.get(name);if(value)headers.set(name,value);
 }
 if(auth)headers.set("Authorization",auth);
 if(oauth){const cookie=walineOAuthRequestCookie(request.headers.get("cookie"),path);if(cookie)headers.set("Cookie",cookie);}
 if(source)headers.set("Origin",source);
 // Never trust arbitrary forwarded headers supplied by a visitor.
 if(clientAddress)headers.set("X-Forwarded-For",clientAddress);
 try {
  let body:string|undefined;
  if(!read){
   if(!headers.get("content-type")?.includes("application/json"))return reply("Only JSON is supported",415);
   const bytes=await boundedBody(request);
   if(bytes===null)return reply("请求内容过长",413);
   body=new TextDecoder().decode(bytes);
  }
  const upstream=await fetch(origin+path+url.search,{method,headers,body,redirect:"manual",signal:AbortSignal.timeout(12000),cache:"no-store"});
  const out=new Headers({"Cache-Control":"no-store","Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff"});
  const type=upstream.headers.get("content-type");
  if(type)out.set("Content-Type",type);
  if(oauth&&oauthPublic){
   for(const cookie of walineOAuthResponseCookies(upstream.headers.getSetCookie(),path,oauthPublic.startsWith("https:")))out.append("Set-Cookie",cookie);
  }
  if(upstream.status>=300&&upstream.status<400){
   const location=upstream.headers.get("location");
   if(!location)return reply("Invalid upstream redirect",502);
   if(oauth){
    if(path!=="/api/oauth"||!gateway||!oauthPublic)return reply("Invalid OAuth redirect",502);
    const external=oauthMode==="start"?walineOAuthExternalRedirect(location,gateway,oauthPublic,url):null;
    const local=oauthMode==="callback"?walineOAuthLocalRedirect(location,new URL(origin),oauthPublic):null;
    if(!external&&!local)return reply("Invalid OAuth redirect",502);
    out.set("Location",external||local!);
    return new Response(null,{status:303,headers:out});
   }
   const target=new URL(location,origin);
   if(["token","access_token","refresh_token","state"].some(key=>target.searchParams.has(key)))return reply("Invalid upstream redirect",502);
   const fromPublic=target.origin===url.origin||target.origin===process.env.BLOG_PUBLIC_ORIGIN;
   const targetPath=target.origin===origin?target.pathname:fromPublic&&target.pathname.startsWith("/waline/")?target.pathname.slice(7):null;
   if(!targetPath||!walineProxyPath(targetPath.slice(1)))return reply("Invalid upstream redirect",502);
   out.set("Location","/waline"+targetPath+target.search+target.hash);
  }
  return new Response(method==="HEAD"?null:upstream.body,{status:upstream.status,headers:out});
 }catch{return reply("Waline 服务暂时不可用，请稍后再试",503);}
};
