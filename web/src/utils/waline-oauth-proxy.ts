/** Narrow OAuth transport boundary for the pinned, managed Waline integration. */
type Env=Record<string,string|undefined>;
const PROVIDERS=new Set(["github","weibo","twitter","facebook","qq","google","oidc","huawei"]);
const NONCE=/^[a-f0-9]{64}$/;
const STATE="eysnter_waline_oauth_state";
const TICKET="eysnter_waline_oauth_ticket";
const COOKIE_RULES={
 [STATE]:{path:"/waline/api/oauth/",sameSite:"Lax",maxAge:600},
 [TICKET]:{path:"/waline/api/oauth/consume/",sameSite:"Strict",maxAge:90},
} as const;
type CookieName=keyof typeof COOKIE_RULES;
export function walineOAuthProvider(value:unknown):boolean{return typeof value==="string"&&PROVIDERS.has(value);}
export function walineOAuthGateway(env:Env=process.env):URL|null {
 if(env.WALINE_OAUTH_ENABLED!=="true")return null;
 try{
  const gateway=new URL(env.WALINE_OAUTH_GATEWAY||"https://oauth.lithub.cc");
  if(gateway.username||gateway.password||gateway.search||gateway.hash||gateway.pathname!=="/")return null;
  if(gateway.protocol==="https:"&&!["localhost","127.0.0.1","[::1]"].includes(gateway.hostname))return gateway;
  if(env.WALINE_OAUTH_TEST_FIXTURE==="1"&&gateway.protocol==="http:"&&gateway.hostname==="127.0.0.1"&&gateway.port)return gateway;
  return null;
 }catch{return null;}
}
export function walineOAuthPublicOrigin(raw=process.env.BLOG_PUBLIC_ORIGIN||"https://blog.eysnter.cn"):string|null{
 try{
  const url=new URL(raw);
  if(url.username||url.password||url.search||url.hash||url.pathname!=="/")return null;
  if(url.protocol!=="https:"&&!(url.protocol==="http:"&&["127.0.0.1","localhost","[::1]"].includes(url.hostname)))return null;
  return url.origin;
 }catch{return null;}
}
export function walineOAuthPath(path:string):boolean{return path==="/api/oauth"||path==="/api/oauth/consume";}
export function walineOAuthQuery(url:URL,path:string,publicOrigin:string):"start"|"callback"|"consume"|null{
 if(url.search.length>16384)return null;
 const p=url.searchParams,keys=[...p.keys()];
 if(keys.length!==new Set(keys).size)return null;
 if(path==="/api/oauth/consume")return keys.length===0?"consume":null;
 if(!walineOAuthProvider(p.get("type")))return null;
 const callback=p.has("code")||p.has("error");
 if(callback){
  if(keys.some(k=>!["type","code","state","error","error_description","session_state","iss","scope","authuser","prompt"].includes(k)))return null;
  if(p.has("code")===p.has("error")||!p.get("state")||p.get("state")!.length>4096)return null;
  if(p.has("code")&&(!p.get("code")||p.get("code")!.length>4096))return null;
  return "callback";
 }
 if(keys.some(k=>k!=="type"&&k!=="redirect"))return null;
 if(p.has("redirect")){
  try{
   const target=new URL(p.get("redirect")||"",publicOrigin);
   if(target.origin!==publicOrigin||target.username||target.password||target.search||target.hash||!["/waline/ui/profile","/waline/ui/profile/"].includes(target.pathname))return null;
  }catch{return null;}
 }
 return "start";
}
export function walineOAuthExternalRedirect(location:string,gateway:URL,publicOrigin:string,start:URL):string|null{
 try{
  if(start.searchParams.has("code")||start.searchParams.has("state"))return null;
  const provider=start.searchParams.get("type");
  if(!walineOAuthProvider(provider)||start.searchParams.getAll("type").length!==1)return null;
  const target=new URL(location);
  // Site-owned X OAuth is a fixed first-party authorize URL, not a second
  // arbitrary gateway. Only initiation can cross this boundary; callbacks may
  // never redirect elsewhere. Require the exact protocol and our own callback.
  if(provider==="twitter"&&target.origin==="https://x.com"&&target.pathname==="/i/oauth2/authorize"){
   if(walineOAuthQuery(start,"/api/oauth",publicOrigin)!=="start"||target.username||target.password||target.hash)return null;
   const p=target.searchParams;
   const allowed=["response_type","client_id","redirect_uri","scope","state","code_challenge","code_challenge_method"];
   if([...p.keys()].length!==allowed.length||allowed.some(key=>p.getAll(key).length!==1))return null;
   if(p.get("response_type")!=="code"||! /^[A-Za-z0-9_-]{6,512}$/.test(p.get("client_id")||"")||
      p.get("redirect_uri")!==publicOrigin+"/waline/api/oauth/?type=twitter"||p.get("scope")!=="tweet.read users.read"||
      !NONCE.test(p.get("state")||"")||p.get("code_challenge_method")!=="S256"||
      ! /^[A-Za-z0-9_-]{43}$/.test(p.get("code_challenge")||""))return null;
   return target.href;
  }
  // Google OIDC authorization is a separate exact first-party endpoint.
  // No relay-issued redirect may broaden scopes, leak a client secret, or
  // bypass a browser-bound PKCE initiation.
  if(provider==="google"&&target.origin==="https://accounts.google.com"&&target.pathname==="/o/oauth2/v2/auth"){
   if(walineOAuthQuery(start,"/api/oauth",publicOrigin)!=="start"||target.username||target.password||target.hash)return null;
   const p=target.searchParams;
   const allowed=["response_type","client_id","redirect_uri","scope","state","nonce","code_challenge","code_challenge_method","prompt"];
   if([...p.keys()].length!==allowed.length||allowed.some(key=>p.getAll(key).length!==1))return null;
   if(p.get("response_type")!=="code"||! /^[A-Za-z0-9_-]{6,256}\.apps\.googleusercontent\.com$/.test(p.get("client_id")||"")||
      p.get("redirect_uri")!==publicOrigin+"/waline/api/oauth/?type=google"||p.get("scope")!=="openid profile"||
      !NONCE.test(p.get("state")||"")||!NONCE.test(p.get("nonce")||"")||p.get("state")===p.get("nonce")||p.get("prompt")!=="select_account"||
      p.get("code_challenge_method")!=="S256"||! /^[A-Za-z0-9_-]{43}$/.test(p.get("code_challenge")||""))return null;
   return target.href;
  }
  if(target.origin!==gateway.origin||target.username||target.password||target.hash)return null;
  if(target.pathname!==gateway.pathname.replace(/\/$/,"")+"/"+provider)return null;
  if([...target.searchParams.keys()].some(k=>k!=="redirect"&&k!=="state")||target.searchParams.getAll("redirect").length!==1||target.searchParams.getAll("state").length!==1)return null;
  const state=target.searchParams.get("state")||"";
  if(!NONCE.test(state))return null;
  const callback=new URL(target.searchParams.get("redirect")||"");
  if(callback.origin!==publicOrigin||callback.username||callback.password||callback.hash||callback.pathname!=="/waline/api/oauth/")return null;
  if(callback.searchParams.get("type")!==provider||callback.searchParams.getAll("type").length!==1)return null;
  if([...callback.searchParams.keys()].some(k=>k!=="type"))return null;
  return target.href;
 }catch{return null;}
}
/** The return from an OAuth callback can only land on the site's fixed profile page. */
export function walineOAuthLocalRedirect(location:string,upstream:URL,publicOrigin:string):string|null{
 try{
  const target=new URL(location,upstream);
  if((target.origin!==upstream.origin&&target.origin!==publicOrigin)||target.username||target.password||target.search||!/^#oauth-flow=[a-f0-9]{32}$/.test(target.hash))return null;
  const p=target.pathname;
  if(p==="/waline/ui/profile/"||p==="/ui/profile/")return "/waline/ui/profile/"+target.hash;
  return null;
 }catch{return null;}
}
export function walineOAuthRequestCookie(raw:string|null,path:string):string|null{
 const names=path==="/api/oauth"?[STATE]:path==="/api/oauth/consume"?[STATE,TICKET]:[];
 if(!names.length||!raw||raw.length>16384)return null;
 const parts=raw.split(";").map(p=>p.trim());
 const output:string[]=[];
 for(const name of names){
  const values=parts.filter(p=>p.startsWith(name+"="));
  if(values.length>1)return null;
  if(values.length===1){const value=values[0].slice(name.length+1);if(!NONCE.test(value))return null;output.push(name+"="+value);}
 }
 return output.length?output.join("; "):null;
}
export function walineOAuthResponseCookies(cookies:string[],path:string,secure:boolean):string[]{
 if(!walineOAuthPath(path))return [];
 const output:string[]=[];
 const used=new Set<string>();
 for(const line of cookies){
  if(typeof line!=="string"||line.length>1024)continue;
  const [pair,...attrs]=line.split(";").map(p=>p.trim());
  const i=pair.indexOf("=");if(i<1)continue;
  const name=pair.slice(0,i) as CookieName;
  const value=pair.slice(i+1);
  if(!Object.hasOwn(COOKIE_RULES,name)||used.has(name)||(path==="/api/oauth/consume"&&name!==TICKET)||attrs.some(a=>/^domain\s*=/i.test(a)))continue;
  const rules=COOKIE_RULES[name];
  const clear=value===""||attrs.some(a=>/^max-age\s*=\s*0$/i.test(a));
  if(!clear&&!NONCE.test(value))continue;
  // Regenerate attributes; do not trust upstream scope or accept unrelated cookies.
  used.add(name);
  output.push(name+"="+(clear?"":value)+"; Path="+rules.path+"; Max-Age="+(clear?0:rules.maxAge)+"; HttpOnly; SameSite="+rules.sameSite+(secure?"; Secure":""));
 }
 return output;
}
