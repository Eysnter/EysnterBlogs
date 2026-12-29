import type {APIRoute} from "astro";
import {catalogPage,parseCatalogRequest,CHAT_CATALOG_PAGE_SIZE} from "@components/chat/chat-share-catalog";
import {friendsConfig} from "@/config/friendsConfig";
import {momentsConfig} from "@/config/momentsConfig";
import {islandMusicLibrary} from "@components/island-journal/island-music-library";
export const prerender=false;
const paths={article:"/articles",friend:"/public/friends",moment:"/public/moments",music:"/public/music",circle:"/public/circle"} as const;
const headers={"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"};
export const GET:APIRoute=async({url})=>{
 const params=parseCatalogRequest(url);
 if(!params)return Response.json({error:"无效的目录参数"},{status:400,headers});
 if((params.kind==="friend"&&!friendsConfig.enable)||(params.kind==="moment"&&!momentsConfig.enable))return Response.json({items:[],total:0,nextOffset:null},{headers});
 // Fixed deployment-owned public resource only. No cookies, credentials,
 // preview context, supplied origin, user-controlled paths, or redirects.
 try{
  const base=(process.env.BLOG_API_ORIGIN||"http://127.0.0.1:18001").replace(/\/+$/,"");
  const response=await fetch(base+paths[params.kind],{cache:"no-store",signal:AbortSignal.timeout(8000),redirect:"error"});
  if(!response.ok)throw Error("Unavailable");
  const data=await response.json();
  const payload=params.kind==="music"&&Array.isArray(data)?islandMusicLibrary(data,false):data;
  return Response.json(catalogPage(params.kind,payload,params.query,params.offset,CHAT_CATALOG_PAGE_SIZE,url.origin),{headers});
 }catch{
  return Response.json({error:"公开分享目录暂不可用"},{status:503,headers});
 }
};