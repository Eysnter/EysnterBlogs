import React,{useEffect,useMemo,useState} from "react";
import type { CompassEntry,CompassShelf } from "@/data/compass";
import { compassDisplayShelves,filterCompassShelves,compassLinkKey,safeCompassHref,normalizeCompassFavorites,quickCompassEntries,type CompassSource } from "@/data/compass-directory";
import {compassBrandPaths} from "@/data/compass-icons";
import {IslandIcon,type IslandIconName} from "./IslandIcon";
import "./island-compass.css";

const FAVORITES_KEY="eysnter:compass:favorites:v1";
const SOURCE_OPTIONS:{value:CompassSource;name:string}[]=[{value:"all",name:"全部站点"},{value:"saved",name:"站长收藏"},{value:"directory",name:"内置目录"},{value:"favorites",name:"我的常用"}];
const BRAND_COLORS:Record<string,string>={google:"#4285f4",gmail:"#d44638",googledrive:"#1fa463",googledocs:"#4285f4",googlesheets:"#0f9d58",googleslides:"#d39a1e",googleforms:"#8347bd",googlecalendar:"#4285f4",googlekeep:"#c98900",googletasks:"#3978dc",googlemaps:"#218959",googleearth:"#256bc5",googletranslate:"#327cc6",googlephotos:"#ce5e48",googlenews:"#4285f4",googlescholar:"#3275ce",googlegemini:"#6575cd",notebooklm:"#3f6484",googleplay:"#238861",googlechrome:"#4285f4",googlefonts:"#d34e43",googlecloud:"#4285f4",googleanalytics:"#e09c21",googlesearchconsole:"#3077b6",firebase:"#d98e00",youtube:"#e83838",blogger:"#dd781b",bilibili:"#1d99b7",baidu:"#5563d7",zhihu:"#157bcd",sinaweibo:"#dc4b55",xiaohongshu:"#e83f61",taobao:"#e37722",tiktok:"#34343d",github:"#30323c",gitee:"#ce3443",csdn:"#c8623b",juejin:"#3285bd",v2ex:"#647986",steam:"#345b82",stackoverflow:"#df8c31",iconify:"#3297b5",excalidraw:"#8260cb"};
function getIcon(entry:Pick<CompassEntry,"icon"|"image"|"label">){
 const brand=(entry.icon||"").split(":").pop()||"";
 const img=safeCompassHref(entry.image)||safeCompassHref(entry.icon);
 const semantic:Record<string,IslandIconName>={"home-rounded":"home","account-balance-wallet-outline-rounded":"wallet","location-on-outline-rounded":"map-pin","play-circle-outline-rounded":"play","movie-outline-rounded":"film","edit-note-rounded":"notebook","menu-book-rounded":"book","code-rounded":"code","emoji-events-outline-rounded":"trophy","forum-outline-rounded":"comment","star-outline-rounded":"star","chat-bubble-outline-rounded":"chat"};
 const fallback=Object.hasOwn(semantic,brand)?semantic[brand]:"globe";
 return {brand,img,body:Object.hasOwn(compassBrandPaths,brand)?compassBrandPaths[brand]:undefined,fallback,color:Object.hasOwn(BRAND_COLORS,brand)?BRAND_COLORS[brand]:"#668c82"};
}
function SiteGlyph({entry,small=false}:{entry:Pick<CompassEntry,"icon"|"image"|"label">;small?:boolean}){
 const {brand,img,body,fallback,color}=getIcon(entry);const [failed,setFailed]=useState(false);
 useEffect(()=>setFailed(false),[img]);
 return <span className={"ij-compass-glyph"+(small?" ij-compass-glyph--small":"")} style={{"--compass-brand":color} as React.CSSProperties} aria-hidden="true">
 {img&&!failed?<img src={img} alt="" loading="lazy" referrerPolicy="no-referrer" onError={()=>setFailed(true)}/>:body?<svg viewBox="0 0 24 24" width={small?20:22} height={small?20:22} fill="currentColor" data-compass-brand={brand} dangerouslySetInnerHTML={{__html:body}}/>:<IslandIcon name={fallback} size={small?20:22}/>}
 </span>
}
function siteDomain(href:string){try{return new URL(href).hostname.replace(/^www\./,"")}catch{return href}}
function CompassLinkCard({entry,favorite,onToggle}:{entry:CompassEntry;favorite:boolean;onToggle:()=>void}){
 return <article className="ij-compass-link-card" data-compass-entry={compassLinkKey(entry.href)}>
  <a className="ij-compass-link" href={entry.href} target="_blank" rel="noopener noreferrer" title={entry.href}>
   <SiteGlyph entry={entry}/><span className="ij-compass-link-copy"><strong>{entry.label}</strong><span className="ij-compass-link-note">{entry.note||siteDomain(entry.href)}</span><small>{siteDomain(entry.href)}</small></span>
  </a>
  <button type="button" className="ij-compass-star" aria-label={(favorite?"取消常用：":"设为常用：")+entry.label} aria-pressed={favorite} title={favorite?"取消常用":"设为常用"} onClick={onToggle}><svg aria-hidden="true" viewBox="0 0 24 24" width="17" height="17" fill={favorite?"currentColor":"none"} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"><path d="m12 3 2.8 5.7 6.3.9-4.6 4.4 1.1 6.3-5.6-3-5.6 3 1.1-6.3L3 9.6l6.2-.9L12 3Z"/></svg></button>
 </article>
}
function validMode(value?:string):CompassSource{return SOURCE_OPTIONS.some(o=>o.value===value)?value as CompassSource:"all";}
export function IslandCompassView({title,description,shelves,unavailable=false,initialQuery="",initialGroup="",initialMode="all"}:{title:string;description:string;shelves:CompassShelf[];unavailable?:boolean;initialQuery?:string;initialGroup?:string;initialMode?:string}){
 const [query,setQuery]=useState(initialQuery),[group,setGroup]=useState(initialGroup),[mode,setMode]=useState<CompassSource>(validMode(initialMode));
 const [favorites,setFavorites]=useState<string[]>([]),[ready,setReady]=useState(false);
 useEffect(()=>{try{setFavorites(normalizeCompassFavorites(JSON.parse(localStorage.getItem(FAVORITES_KEY)||"[]")))}catch{}setReady(true)},[]);
 useEffect(()=>{if(ready)try{localStorage.setItem(FAVORITES_KEY,JSON.stringify(favorites))}catch{}},[ready,favorites]);
 useEffect(()=>{if(!ready)return;const url=new URL(location.href);for(const key of ["q","group","view"])url.searchParams.delete(key);if(query)url.searchParams.set("q",query);if(group)url.searchParams.set("group",group);if(mode!=="all")url.searchParams.set("view",mode);history.replaceState(history.state,"",url.pathname+url.search+url.hash)},[ready,query,group,mode]);
 useEffect(()=>{const onPop=()=>{const p=new URLSearchParams(location.search);setQuery(p.get("q")||"");setGroup(p.get("group")||"");setMode(validMode(p.get("view")||"all"))};window.addEventListener("popstate",onPop);return()=>window.removeEventListener("popstate",onPop)},[]);
 const allShelves=useMemo(()=>compassDisplayShelves(shelves,"all"),[shelves]);
 const visible=useMemo(()=>compassDisplayShelves(shelves,mode),[shelves,mode]);
 const scoped=useMemo(()=>filterCompassShelves(visible,"","",mode==="favorites"?favorites:undefined),[visible,mode,favorites]);
 const results=useMemo(()=>filterCompassShelves(scoped,query,group),[scoped,query,group]);
 const total=allShelves.reduce((n,s)=>n+s.entries.length,0),matched=results.reduce((n,s)=>n+s.entries.length,0);
 const quick=useMemo(()=>quickCompassEntries(allShelves,favorites),[allShelves,favorites]);
 const setSource=(next:CompassSource)=>{setMode(next);setGroup("")};
 const toggle=(href:string)=>{const key=compassLinkKey(href);if(!key)return;setFavorites(old=>old.includes(key)?old.filter(x=>x!==key):[key,...old].slice(0,100))};
 const showQuick=!query.trim()&&!group&&mode==="all"&&quick.length>0;
 return <div className="ij-compass-page" data-compass-mode={mode}>
  <header className="ij-compass-cover">
   <div className="ij-compass-title-row">
    <span className="ij-compass-heading-mark" aria-hidden="true"><IslandIcon name="compass" size={38}/></span>
    <div className="ij-compass-intro"><div className="ij-compass-kicker">ISLAND GUIDE <span>航海索引</span></div><h1>{title}</h1><p>{description||"值得常来逛逛的站点，按用途整理在这里。"}</p></div>
    <div className="ij-compass-number"><b>{total}</b><span>个站点 · {allShelves.length} 组</span></div>
   </div>
   <div className="ij-compass-search-row">
    <label className="ij-compass-search"><IslandIcon name="search" size={21}/><input aria-label="搜索站点" type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="搜索网站、域名或用途…"/>{query&&<button type="button" onClick={()=>setQuery("")} aria-label="清空搜索">清空</button>}</label>
    <span className="ij-compass-search-hint">按名称、说明、分类查找</span>
   </div>
   <nav className="ij-compass-modes" aria-label="站点来源">{SOURCE_OPTIONS.map(option=><button type="button" key={option.value} aria-pressed={mode===option.value} onClick={()=>setSource(option.value)}>{option.value==="favorites"&&<IslandIcon name="star" size={14}/>}<span>{option.name}</span>{option.value==="favorites"&&favorites.length>0&&<small>{favorites.length}</small>}</button>)}</nav>
  </header>
  {unavailable&&<p className="ij-compass-unavailable" role="status">站长收藏暂时无法读取；内置目录仍可正常使用。</p>}
  {showQuick&&<section className="ij-compass-quick" aria-label={favorites.length?"我的常用速达":"推荐速达"}>
   <div className="ij-compass-quick-heading"><h2><IslandIcon name="pin" size={17}/>{favorites.length?"我的速达":"推荐速达"}</h2><span>{favorites.length?"当前浏览器收藏":"常用入口，可用卡片星标替换"}</span></div>
   <div className="ij-compass-quick-grid">{quick.map((entry,i)=><a key={compassLinkKey(entry.href)+i} href={entry.href} target="_blank" rel="noopener noreferrer"><SiteGlyph entry={entry} small/><span>{entry.label}</span></a>)}</div>
  </section>}
  <div className="ij-compass-filter">
   <div className="ij-compass-filter-heading"><h2><IslandIcon name="folder" size={18}/> 分类浏览</h2><span aria-live="polite">{matched} 个站点{query&&" · 搜索结果"}</span></div>
   <nav className="ij-compass-categories" aria-label="站点分类"><button type="button" aria-pressed={!group} onClick={()=>setGroup("")}>全部分类<small>{scoped.reduce((n,s)=>n+s.entries.length,0)}</small></button>{scoped.map(sh=><button key={sh.displayKey} type="button" aria-pressed={group===sh.displayKey||group===sh.key} onClick={()=>setGroup(group===sh.displayKey?"":sh.displayKey)}>{sh.name}<small>{sh.entries.length}</small></button>)}</nav>
  </div>
  {results.length?results.map((sh,index)=><section className="ij-compass-shelf" key={sh.displayKey} data-compass-shelf={sh.displayKey}>
   <div className="ij-compass-shelf-heading"><span className="ij-compass-shelf-index">{String(index+1).padStart(2,"0")}</span><div><h2>{sh.name}</h2><p>{sh.blurb||(sh.source==="saved"?"站长手动收录":"精选官方网站")}</p></div><span className="ij-compass-shelf-count">{sh.entries.length}</span></div>
   <div className="ij-compass-grid">{sh.entries.map((entry,i)=><CompassLinkCard key={entry.href+"-"+entry.label+"-"+i} entry={entry} favorite={favorites.includes(compassLinkKey(entry.href))} onToggle={()=>toggle(entry.href)}/>)}</div>
  </section>):<section className="ij-compass-empty" role="status"><IslandIcon name={mode==="favorites"?"star":"search"} size={38}/><h2>{mode==="favorites"&&!favorites.length?"还没有常用站点":"没有匹配的站点"}</h2><p>{mode==="favorites"&&!favorites.length?"点击任一网站旁的星标，将它固定到自己的速达。":"试试其他关键词或取消分类筛选。"}</p><button type="button" onClick={()=>{setQuery("");setGroup("");setMode("all")}}>浏览全部站点</button></section>}
  <p className="ij-compass-foot">内置目录是只读参考；星标仅保存在当前浏览器，站长收藏不会因此被修改。</p>
 </div>
}
