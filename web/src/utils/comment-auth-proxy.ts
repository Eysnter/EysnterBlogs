/** Only native comment endpoints may forward a verified-chat candidate bearer. */
const localHost=(host:string)=>["127.0.0.1","localhost","[::1]"].includes(host);
// Local aliases and trusted TLS reverse proxies follow the chat proxy's exact Host rules.
export function validCommentOrigin(origin:string,request:URL,rawHost:string|null,publicOrigin?:string){
 try{
  const supplied=new URL(origin);
  if(supplied.origin!==origin||!["http:","https:"].includes(supplied.protocol))return false;
  if(rawHost){
   if(!/^(?:[a-zA-Z0-9.-]+|\[::1\])(?::[0-9]{1,5})?$/.test(rawHost))return false;
   if(new URL(supplied.protocol+"//"+rawHost).host!==supplied.host)return false;
  }
  if(supplied.origin===request.origin)return true;
  if(!rawHost)return false;
  if(localHost(request.hostname)&&localHost(supplied.hostname)&&supplied.port===request.port&&supplied.protocol===request.protocol)return true;
  if(publicOrigin){
   const configured=new URL(publicOrigin);
   return configured.protocol==="https:"&&configured.pathname==="/"&&!configured.search&&!configured.hash&&!configured.username&&!configured.password&&configured.origin===supplied.origin;
  }
  return false;
 }catch{return false}
}
export function commentAuthHeaders(request:Request,required=false,publicOrigin=process.env.BLOG_PUBLIC_ORIGIN||"https://blog.eysnter.cn"):Record<string,string>|Response{
 const received=request.headers.get("authorization");
 if(received===null&&!required)return {};
 const origin=request.headers.get("origin");
 const fetchSite=request.headers.get("sec-fetch-site");
 if((fetchSite!==null&&fetchSite!=="same-origin"&&fetchSite!=="none")||(origin!==null&&!validCommentOrigin(origin,new URL(request.url),request.headers.get("host"),publicOrigin))){
  return reply("评论账号请求来源不受信任",403);
 }
 if(!received||!/^Bearer eychat_[A-Za-z0-9_-]{43}$/.test(received)){
  return reply("正式账号会话无效，请重新登录",401);
 }
 return {Authorization:received,...(origin?{Origin:origin}:{})};
}
export function reply(detail:string,status:number){
 return new Response(JSON.stringify({detail}),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"private, no-store"}});
}


