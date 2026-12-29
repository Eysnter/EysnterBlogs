import {readFileSync,writeFileSync,mkdirSync,copyFileSync} from "node:fs";
import {resolve} from "node:path";
const source=resolve(process.argv[2]||".local/waline-client-package/package");
const dest=resolve("public/assets/vendor/waline-3.16.1");
const pkg=JSON.parse(readFileSync(resolve(source,"package.json"),"utf8"));
if(pkg.name!=="@waline/client"||pkg.version!=="3.16.1")throw new Error("Expected official @waline/client 3.16.1");
mkdirSync(dest,{recursive:true});
let js=readFileSync(resolve(source,"dist/waline.umd.js"),"utf8");
const replacements=[["C=({lang:e,serverURL:t})=>{let n=1024,r=(window.innerWidth-n)/2,i=(window.innerHeight-600)/2;if(S())return location.href=`${t.replace(/\\/$/u,``)}/ui/login?lng=${encodeURIComponent(e)}&redirect=${encodeURIComponent(location.href)}`,new Promise(()=>{});let a=window.open(`${t.replace(/\\/$/u,``)}/ui/login?lng=${encodeURIComponent(e)}`,`_blank`,`width=${n},height=600,left=${r},top=${i},scrollbars=no,resizable=no,status=no,location=no,toolbar=no,menubar=no`);return a?.postMessage({type:`TOKEN`,data:null},`*`),new Promise(e=>{let t=({data:n})=>{n&&typeof n==`object`&&n.type===`userInfo`&&n.data.token&&(a?.close(),window.removeEventListener(`message`,t),e(n.data))};window.addEventListener(`message`,t)})}","C=({lang:e,serverURL:t})=>{let n=Math.min(1024,window.innerWidth),r=(window.innerWidth-n)/2,i=Math.max(0,(window.innerHeight-600)/2),o=new URL(t,location.href).origin,a=window.open(`${t.replace(/\\/$/u,``)}/ui/login?lng=${encodeURIComponent(e)}${o===location.origin&&localStorage.getItem(`EYSNTER_WALINE_LOGOUT`)?`&eysnter_choose=1`:``}`,`_blank`,`width=${n},height=600,left=${r},top=${i},scrollbars=yes,resizable=yes`);return new Promise(e=>{if(!a){alert(`请允许打开登录窗口后重试`);e({});return}let timer=0,start=Date.now(),finish=n=>{clearInterval(timer);window.removeEventListener(`message`,handler);try{a.close()}catch{}e(n)},handler=event=>{let n=event.data;if(event.origin!==o||event.source!==a||!n||typeof n!==`object`||n.type!==`userInfo`||typeof n.data?.token!==`string`)return;if(o===location.origin)localStorage.removeItem(`EYSNTER_WALINE_LOGOUT`);finish(n.data)};window.addEventListener(`message`,handler);timer=setInterval(()=>{try{if(a.closed||Date.now()-start>300000)finish({});else a.postMessage({type:`TOKEN`,data:null},o)}catch{}},500)})}"],["c=new URLSearchParams({lng:t,token:s.value.token});window.open(`${n}/ui/profile?${c.toString()}`,`_blank`,`width=${r},height=720,left=${a},top=${o},scrollbars=no,resizable=no,status=no,location=no,toolbar=no,menubar=no`)?.postMessage({type:`TOKEN`,data:s.value.token},`*`)","c=new URLSearchParams({lng:t}),u=new URL(n,location.href).origin,p=window.open(`${n}/ui/profile?${c.toString()}`,`_blank`,`width=${r},height=720,left=${a},top=${o},scrollbars=yes,resizable=yes`);if(p){let tries=0,timer=setInterval(()=>{try{if(p.closed||++tries>20){clearInterval(timer);return}if(u===location.origin&&!p.location.pathname.startsWith(new URL(n,location.href).pathname+`/ui/`))return;p.postMessage({type:`TOKEN`,data:s.value.token},u)}catch{}},400)}"]];
replacements.push(["WALINE_USER`","EYSNTER_WALINE_USER`"]);
replacements.push(["let e=new URLSearchParams(location.search).get(`token`);if(!e)return;let r=await fetch(`${c?.value.serverURL}/token`,{headers:{Authorization:`Bearer ${e}`}}).then(e=>e.json()).catch(e=>(console.error(e),{}));!r.errno&&r?.data?.objectId&&(n.value={...r.data,token:e});let i=new URL(window.location.href);i.searchParams.delete(`token`),history.replaceState(null,``,i.pathname+(i.searchParams.toString()?`?${i.searchParams.toString()}`:``)+i.hash)","/* Managed login only accepts explicit verified popup sessions. */"]);
// Astro standalone normalizes extensionless routes with 301 before app dispatch. Preserve write verbs by requesting slash paths directly.
const paths=[["article?",2],["comment?",4],["comment/${r}?",2],["user?",1]];
for(const [suffix,count] of paths){
 const before="${p(e)}"+suffix;
 if(js.split(before).length!==count+1)throw new Error("Waline API preimage changed: "+suffix);
 js=js.split(before).join(before.slice(0,-1)+"/?");
}

for(const [before,after] of replacements){
 if(js.split(before).length!==2)throw new Error("Waline upstream security patch preimage changed");
 js=js.replace(before,()=>after);
}
writeFileSync(resolve(dest,"waline.umd.js"),js);
copyFileSync(resolve(source,"dist/waline.css"),resolve(dest,"waline.css"));
copyFileSync(resolve(source,"LICENSE"),resolve(dest,"LICENSE"));
writeFileSync(resolve(dest,"README.txt"),"Official @waline/client v3.16.1 (MIT). Source: https://github.com/walinejs/waline. Local popup hardening: validate origin and source, bound lifetime, remove token URL, use exact-origin profile message and provider-scoped storage. See web/scripts/vendor-waline-client.mjs.\n");
console.log("Vendored Waline 3.16.1 with checked popup, storage and API routing patches.");
