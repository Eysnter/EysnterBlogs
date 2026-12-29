import type { CompassShelf,CompassEntry } from "./compass.ts";
import {compassPresets} from "./compass-presets.ts";
export type CompassSource="all"|"saved"|"directory"|"favorites";
export type CompassDisplayShelf=CompassShelf&{source:"saved"|"directory";displayKey:string};

export function safeCompassHref(value:unknown):string|null{
 if(typeof value!=="string"||!value||value.length>2048||/[\s\\\u0000-\u001f\u007f]/.test(value))return null;
 if(value.startsWith("/")&&!value.startsWith("//"))return value;
 try{const url=new URL(value);return /^https?:\/\//i.test(value)&&["http:","https:"].includes(url.protocol)&&!url.username&&!url.password&&url.hostname?value:null}catch{return null}
}
export function compassLinkKey(value:unknown):string{
 const href=safeCompassHref(value);if(!href)return "";
 if(href.startsWith("/"))return href;
 const url=new URL(href);return url.hostname.toLowerCase().replace(/^www\./,"")+(url.port?":"+url.port:"")+url.pathname.replace(/\/+$/,"")+url.search+url.hash;
}
export function normalizeCompassFavorites(value:unknown):string[]{
 if(!Array.isArray(value))return [];
 return [...new Set(value.filter((v):v is string=>typeof v==="string"&&v.length>0&&v.length<=2048))].slice(0,100);
}
export function compassDisplayShelves(saved:CompassShelf[],mode:CompassSource="all"):CompassDisplayShelf[]{
 const visibleSaved=(Array.isArray(saved)?saved:[]).filter(sh=>sh&&Array.isArray(sh.entries)).map(sh=>({...sh,source:"saved" as const,displayKey:"saved:"+sh.key,entries:sh.entries.filter(e=>e&&typeof e.label==="string"&&safeCompassHref(e.href))})).filter(sh=>sh.entries.length);
 const savedUrls=new Set(visibleSaved.flatMap(sh=>sh.entries.map(e=>compassLinkKey(e.href))));
 const directory=compassPresets.map(sh=>({...sh,source:"directory" as const,displayKey:"directory:"+sh.key,entries:mode==="directory"?[...sh.entries]:sh.entries.filter(e=>!savedUrls.has(compassLinkKey(e.href)))})).filter(sh=>sh.entries.length);
 return mode==="saved"?visibleSaved:mode==="directory"?directory:[...visibleSaved,...directory];
}
export function filterCompassShelves(shelves:CompassDisplayShelf[],query:string,group:string,favorites?:readonly string[]):CompassDisplayShelf[]{
 const terms=query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
 const matchedGroup=group?(shelves.find(sh=>sh.displayKey===group)||shelves.find(sh=>sh.key===group))?.displayKey:"";
 return shelves.filter(sh=>!group||sh.displayKey===matchedGroup).map(sh=>({...sh,entries:sh.entries.filter(e=>{
  const matchesFavorite=!favorites||favorites.includes(compassLinkKey(e.href));
  const text=[sh.name,sh.blurb,e.label,e.note,e.href].join(" ").toLocaleLowerCase();
  return matchesFavorite&&terms.every(term=>text.includes(term));
 })})).filter(sh=>sh.entries.length);
}
const QUICK=["google.com","baidu.com","bilibili.com","github.com","mail.google.com","weibo.com"];
export function quickCompassEntries(shelves:CompassDisplayShelf[],favorites:readonly string[]):CompassEntry[]{
 const entries=shelves.flatMap(sh=>sh.entries),keys=favorites.length?favorites:QUICK;
 return keys.flatMap(key=>{const e=entries.find(row=>compassLinkKey(row.href)===key);return e?[e]:[]}).slice(0,8);
}
