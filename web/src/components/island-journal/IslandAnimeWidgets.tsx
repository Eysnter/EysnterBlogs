import React from "react";
import type {AnimeItem} from "../../data/anime";
import {IslandIcon} from "./IslandIcon";
import {ANIME_STATUS,animeFacets,animeFilterHref,animeProgress} from "./island-anime-data";
import "./island-anime.css";
type Props={id:"anime-status"|"anime-genres"|"anime-watching";items:AnimeItem[];title?:string;limit?:number};
export function IslandAnimeWidget({id,items,title,limit=6}:Props){
 const data=animeFacets(items);const watching=items.filter(x=>x.status==="watching");
 const label=title||({"anime-status":"追番进度总览","anime-genres":"番剧标签索引","anime-watching":"正在追"}[id]);
 return <div className="ij-widget-card ij-anime-widget" data-anime-widget={id}>
  <div className="ij-widget-head"><span className="ij-widget-head-title"><IslandIcon name={id==="anime-genres"?"tag":id==="anime-watching"?"play":"anime"} size={18}/>{label}</span><a href="/anime/" aria-label="全部番剧">全部 ›</a></div>
  {id==="anime-status"?(items.length?<div className="ij-anime-widget-rows">{ANIME_STATUS.map(s=><a href={animeFilterHref("status",s.id)} key={s.id}><span className="ij-anime-status" data-status={s.id}>{s.label}</span><b>{data.counts[s.id]} 部</b></a>)}</div>:<p className="ij-anime-widget-empty">暂无追番记录</p>):
   id==="anime-genres"?(data.genres.length?<div className="ij-anime-widget-tags">{data.genres.slice(0,Math.max(1,limit*2)).map(t=><a key={t.name} className="ij-anime-widget-tag" href={animeFilterHref("genre",t.name)}>#{t.name} ({t.count})</a>)}</div>:<p className="ij-anime-widget-empty">暂无番剧标签</p>):
   watching.length?<div className="ij-anime-widget-current">{watching.slice(0,Math.max(1,limit)).map((x,i)=>{const p=animeProgress(x);return <article key={x.id||x.title+i}><h4><a href={animeFilterHref("status","watching")}>{x.title}</a></h4>{p&&<div className="ij-anime-progress"><span>观看进度 <b>{p.label}</b></span>{p.percent!==null&&<progress max={100} value={p.percent} aria-label={x.title+"观看进度"}/>}</div>}</article>;})}</div>:<p className="ij-anime-widget-empty">暂无正在追的番剧</p>}
 </div>;
}
