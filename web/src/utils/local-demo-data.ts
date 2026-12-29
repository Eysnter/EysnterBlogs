export function localDemoRequestAllowed(request?:Request):boolean {
 if (!request || !["true","1"].includes((process.env.BLOG_LOCAL_DEMO_ALLOWED||"").trim().toLowerCase())) return false;
 try {
  const raw=(process.env.BLOG_PUBLIC_ORIGIN||"").trim().replace(/\/+$/,"");
  const fixed=new URL(raw),actual=new URL(request.url);
  return ["http:","https:"].includes(fixed.protocol)&&["localhost","127.0.0.1","[::1]"].includes(fixed.hostname)&&!!fixed.port&&
   !fixed.username&&!fixed.password&&!fixed.search&&!fixed.hash&&fixed.origin===raw&&
   // Astro Node replaces untrusted/unlisted request hosts with its server-owned
   // localhost:<port> fallback. Only accept that alias for the same explicitly
   // loopback-bound process and configured protocol+port; never inspect Host.
   (actual.origin===raw||
    (actual.hostname==="localhost"&&actual.protocol===fixed.protocol&&actual.port===fixed.port&&
     ["localhost","127.0.0.1","::1","[::1]"].includes((process.env.HOST||"").trim())&&
     (process.env.PORT||"").trim()===fixed.port));
 }catch{return false}
}
export function isLocalDemoData(profile:{visitAnalytics?:{demoDataEnabled?:boolean;demoDataAllowed?:boolean}}|null|undefined, request?:Request):boolean {
 return localDemoRequestAllowed(request)&&profile?.visitAnalytics?.demoDataAllowed===true&&profile.visitAnalytics.demoDataEnabled===true;
}
export function demoFriendHealth(){
 const values=[["online",126],["online",238],["online",410],["slow",1680],["offline",null],["blocked",null],["unknown",null],["restricted",null]] as const;
 return {items:Object.fromEntries(values.map(([status,latency_ms],i)=>["demo-"+(i+1),{status,latency_ms}])),checked_at:null,simulated:true};
}
