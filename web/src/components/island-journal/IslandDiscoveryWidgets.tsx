import React,{useEffect,useMemo,useRef,useState} from "react";
import {Card} from "animal-island-ui";
import {widgetItemHostAttrs} from "@utils/widget-card-bg";
import type {IslandCenterItem} from "@utils/island-center-layout";
import {IslandIcon} from "./IslandIcon";
import {IslandSocialIcon,islandSocialIconKey} from "./IslandSocialIcon";
import {announcementClosedUntil,announcementKey,estimateIslandTagWidth,packIslandTags,sortIslandTags,type DiscoveryTag,type TagSort} from "./island-discovery";
import "./island-discovery.css";
type T=(s:string)=>string;

export function IslandTagPack({tags,limit,mode,width=240,preview=false}:{tags:DiscoveryTag[];limit?:number;mode?:TagSort;width?:number;preview?:boolean}){
 const ordered=useMemo(()=>sortIslandTags(tags,mode),[tags,mode]);
 const cloud=useRef<HTMLDivElement>(null),measure=useRef<HTMLDivElement>(null);
 const initial=useMemo(()=>packIslandTags(ordered,limit,width,7,estimateIslandTagWidth),[ordered,limit,width]);
 const [rows,setRows]=useState(initial);
 useEffect(()=>{setRows(initial);if(preview||!cloud.current||!measure.current)return;
  const fit=()=>{const el=cloud.current,measurer=measure.current;if(!el||!measurer||el.clientWidth<1)return;
   const sizes=new Map<string,number>();for(const node of measurer.querySelectorAll<HTMLElement>("[data-tag-measure]"))sizes.set(node.dataset.tagMeasure||"",node.getBoundingClientRect().width);
   const gap=parseFloat(getComputedStyle(el).columnGap)||7;setRows(packIslandTags(ordered,limit,el.clientWidth,gap,tag=>sizes.get(tag.url)||estimateIslandTagWidth(tag)));
  };
  const observer=new ResizeObserver(fit);observer.observe(cloud.current);fit();document.fonts?.ready.then(fit).catch(()=>{});
  return()=>observer.disconnect();
 },[initial,ordered,limit,preview]);
 return <div className="ij-tag-pack-root" data-tag-limit={limit??"auto"} data-tag-visible={rows.reduce((count,row)=>count+row.length,0)}>
  <div ref={cloud} className="ij-tag-cloud ij-tag-cloud--packed">{rows.map((row,i)=><div className="ij-tag-pack-row" key={i}>{row.map(tag=><a className="ij-sticker-tag" key={tag.url} href={tag.url}><span className="ij-filter-chip">#{tag.name} ({tag.count})</span></a>)}</div>)}</div>
  {!preview&&<div ref={measure} aria-hidden="true" className="ij-tag-measure">{ordered.slice(0,limit===undefined?250:Math.max(1,Math.min(50,Math.round(limit)))).map(tag=><span key={tag.url} className="ij-filter-chip" data-tag-measure={tag.url}>#{tag.name} ({tag.count})</span>)}</div>}
 </div>
}
type Social={name:string;url:string;icon:string};
export function IslandSocialOverflow({links,t}:{links:Social[];t:T}){
 const [expanded,setExpanded]=useState(false);
 const link=(v:Social)=><a key={v.name+v.url} href={v.url} target="_blank" rel="noopener noreferrer" aria-label={v.name} title={v.name} data-social-brand={islandSocialIconKey(v.icon,v.name).split(":").pop()} className="ij-social-btn"><IslandSocialIcon icon={v.icon} name={v.name}/></a>;
 if(!links.length)return null;
 return <div className="ij-social-row ij-social-overflow">{links.slice(0,4).map(link)}{links.length>4&&<button type="button" className="ij-social-btn ij-social-more" aria-expanded={expanded} aria-label={expanded?t("收起更多社交链接"):t("展开更多社交链接")} title={t("更多社交链接")} onClick={()=>setExpanded(v=>!v)}>{expanded?"−":"+"+(links.length-4)}</button>}{expanded&&<div className="ij-social-extra">{links.slice(4).map(link)}</div>}</div>
}
export function IslandAnnouncement({site,text,closable,duration=86400,title,preview,t}:{site:string;text:string;closable:boolean;duration?:number;title?:string;preview?:boolean;t:T}){
 const key=announcementKey(site,text);const [closed,setClosed]=useState(false);
 useEffect(()=>{setClosed(false);if(preview||!closable)return;try{setClosed(announcementClosedUntil(localStorage.getItem(key)))}catch{}},[key,preview,closable]);
 const close=()=>{if(preview)return;try{localStorage.setItem(key,String(Date.now()+Math.max(60,Math.min(2592000,duration||86400))*1000))}catch{}setClosed(true)};
 if(!text||closed&&closable&&!preview)return null;
 return <div className="ij-tape-wrap"><span className="ij-washi-tape ij-washi-tape--amber" aria-hidden="true"/><Card type="dashed" className="ij-widget-card"><div className="ij-widget-head"><span className="ij-widget-head-title"><IslandIcon name="sticky-note" size={18}/><span>{title||t("海岛公告小贴士")}</span></span>{closable&&<button type="button" onClick={close} className="ij-announcement-close" title={t("暂时关闭公告")} aria-label={t("暂时关闭公告")}>×</button>}</div><div style={{fontSize:13,lineHeight:1.75,color:"var(--ij-ink)",whiteSpace:"pre-line"}}>{text}</div></Card></div>
}
export type DiscoveryBrief={id:number;slug:string;title:string;description?:string;category?:string;published?:string};
export function IslandDiscoveryCard({id,title,posts,random=false,limit=4,preview=false,item}:{id:string;title:string;posts:DiscoveryBrief[];random?:boolean;limit?:number;preview?:boolean;item?:IslandCenterItem}){
 const [offset,setOffset]=useState(0),[collapsed,setCollapsed]=useState(Boolean(item?.defaultCollapsed)),n=Math.max(1,Math.min(20,Math.round(limit)||4));
 const entries=posts.length?Array.from({length:Math.min(posts.length,n)},(_,i)=>posts[(offset+i)%posts.length]):[];
 const {style,...attrs}=widgetItemHostAttrs(item);const css=Object.fromEntries((style||"").split(";").filter(Boolean).map(pair=>{const i=pair.indexOf(":");return [pair.slice(0,i),pair.slice(i+1)]})) as React.CSSProperties;
 return <div className="ij-widget-host" {...attrs} style={css} data-widget-collapsed={collapsed?"true":undefined}><Card pattern={random?"app-yellow":"default"} className="ij-widget-card ij-discovery-card" data-center-card={id}><div className="ij-widget-head"><span className="ij-widget-head-title"><IslandIcon name={random?"compass":"bookmark"} size={19}/><span>{title}</span></span>{item?.defaultCollapsed&&<button type="button" className="ij-widget-jump" aria-expanded={!collapsed} onClick={()=>!preview&&setCollapsed(v=>!v)}>{collapsed?"展开":"收起"}</button>}{!collapsed&&random&&posts.length>n&&<button type="button" className="ij-widget-jump" onClick={()=>!preview&&setOffset(v=>(v+n)%posts.length)}>换一批</button>}</div>{!collapsed&&(entries.length?<ul className="ij-discovery-list">{entries.map((p,i)=><li key={p.id}><a href={preview?"#":"/posts/"+p.slug+"/"}><span className="ij-discovery-index">{String(i+1).padStart(2,"0")}</span><span className="ij-discovery-copy"><strong>{p.title}</strong>{(p.category||p.published)&&<small>{[p.category,p.published?.slice(0,10)].filter(Boolean).join(" · ")}</small>}</span><span aria-hidden="true">›</span></a></li>)}</ul>:<p className="ij-discovery-empty">暂无符合条件的公开文章</p>)}</Card></div>
}
