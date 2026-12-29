import React,{useMemo,useState} from "react";
import {IslandIcon} from "./IslandIcon";
import type {AnimeItem} from "../../data/anime";
import {ANIME_STATUS,animeCategoryLabel,animeFacets,animeProgress,animeStatus,filterAnime,type AnimeStatusFilter} from "./island-anime-data";
import "./island-anime.css";
type Props={title:string;description:string;animes:AnimeItem[];pageSize?:number;initialStatus?:string;initialGenre?:string;initialCategory?:string;unavailable?:boolean};
const StatusMark=({status}:{status:string})=><span className="ij-anime-status" data-status={status}>{ANIME_STATUS.find(s=>s.id===status)?.label||"未分类"}</span>;
function Cover({item}:{item:AnimeItem}){
 const [broken,setBroken]=useState(false);
 return <div className="ij-anime-cover">{item.cover&&!broken?<img src={item.cover} alt={item.title} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={()=>setBroken(true)}/>:<div className="ij-anime-placeholder"><IslandIcon name="anime" size={31}/><span>暂无封面</span></div>}</div>;
}
export function IslandAnimeView({title,description,animes,pageSize=12,initialStatus,initialGenre="",initialCategory="",unavailable=false}:Props){
 const [status,setStatus]=useState<AnimeStatusFilter>(animeStatus(initialStatus));const [genre,setGenre]=useState(initialGenre);const [category,setCategory]=useState(initialCategory);const [query,setQuery]=useState("");const [page,setPage]=useState(1);
 const facets=useMemo(()=>animeFacets(animes),[animes]);const filtered=useMemo(()=>filterAnime(animes,status,genre,category,query),[animes,status,genre,category,query]);
 const size=Math.max(1,Math.min(50,pageSize));const pages=Math.max(1,Math.ceil(filtered.length/size));const activePage=Math.min(page,pages); const paged=filtered.slice((activePage-1)*size,activePage*size);
 const chooseStatus=(value:AnimeStatusFilter)=>{setStatus(value);setPage(1);};const chooseGenre=(value:string)=>{setGenre(value);setPage(1);};const chooseCategory=(value:string)=>{setCategory(value);setPage(1);};
 const reset=()=>{setStatus("all");setGenre("");setCategory("");setQuery("");setPage(1);};
 return <div className="ij-anime-page">
  <section className="ij-anime-sheet ij-anime-intro" data-center-card="anime-main">
   <div><span className="ij-anime-eyebrow"><IslandIcon name="anime" size={18}/> WATCH LOG · 追番手账</span><h1>{title||"追番手账"}</h1><p>{description||"收藏喜欢的故事，把追过的每一部记下来。"}</p></div>
   <div className="ij-anime-intro-count"><strong>{animes.length}</strong><span>部收藏</span></div>
  </section>
  <section className="ij-anime-sheet ij-anime-controls" data-center-card="anime-filters" aria-label="番剧筛选">
   <div className="ij-anime-search"><IslandIcon name="search" size={19}/><input aria-label="搜索番剧" placeholder="搜索名称、简介或标签" value={query} onChange={e=>{setQuery(e.target.value);setPage(1);}}/>{query&&<button type="button" onClick={()=>{setQuery("");setPage(1);}} aria-label="清除搜索">清除</button>}</div>
   <div className="ij-anime-status-tabs" role="group" aria-label="观看状态">
    <button type="button" data-anime-filter="status" aria-pressed={status==="all"} onClick={()=>chooseStatus("all")}>全部 <b>{animes.length}</b></button>
    {ANIME_STATUS.map(s=><button type="button" key={s.id} data-anime-filter="status" data-status={s.id} aria-pressed={status===s.id} onClick={()=>chooseStatus(s.id)}>{s.label} <b>{facets.counts[s.id]}</b></button>)}
   </div>
   {facets.categories.length>0&&<div className="ij-anime-facets"><span>类别</span><button type="button" aria-pressed={!category} onClick={()=>chooseCategory("")}>不限</button>{facets.categories.map(f=><button type="button" key={f.name} data-anime-filter="category" aria-pressed={category===f.name} onClick={()=>chooseCategory(f.name)}>{animeCategoryLabel(f.name)} · {f.count}</button>)}</div>}
   {facets.genres.length>0&&<div className="ij-anime-facets"><span>标签</span><button type="button" aria-pressed={!genre} onClick={()=>chooseGenre("")}>不限</button>{facets.genres.map(f=><button type="button" key={f.name} data-anime-filter="genre" aria-pressed={genre===f.name} onClick={()=>chooseGenre(genre===f.name?"":f.name)}>#{f.name} <small>{f.count}</small></button>)}</div>}
  </section>
  <div className="ij-anime-results"><h2>收藏书架 <span aria-live="polite">{filtered.length} 部</span></h2>{(status!=="all"||query||genre||category)&&<button type="button" onClick={reset}>清空筛选</button>}</div>
  {paged.length===0?<section className="ij-anime-sheet ij-anime-empty"><IslandIcon name="anime" size={34}/><h3>{unavailable?"暂时无法读取番剧":animes.length?"没有符合条件的番剧":"追番书架还是空的"}</h3><p>{unavailable?"请稍后刷新再试。":animes.length?"可以换个状态或清空筛选。":"站主记录番剧后，这里会自动展示。"}</p>{animes.length>0&&<button type="button" onClick={reset}>查看全部</button>}</section>:
  <div className="ij-anime-shelf" data-center-card="anime-shelf">
   {paged.map((item,i)=>{const progress=animeProgress(item);return <article className="ij-anime-sheet ij-anime-entry" data-anime-entry key={item.id||item.title+i}>
     <Cover item={item}/><div className="ij-anime-entry-content">
      <div className="ij-anime-entry-kicker"><StatusMark status={item.status}/>{item.category&&<span>{animeCategoryLabel(item.category)}</span>}{item.year&&<span>{item.year}</span>}{item.isFavorite&&<span className="ij-anime-favorite" title="站主收藏">♥ 收藏</span>}</div>
      <h3>{item.link?<a href={item.link} target="_blank" rel="noopener noreferrer">{item.title}</a>:item.title}</h3>
      {item.rating>0&&<span className="ij-anime-rating"><span aria-hidden="true">★</span> {item.rating.toFixed(1)} / 10</span>}
      {item.description&&<p className="ij-anime-description">{item.description}</p>}
      {!!item.genres?.length&&<div className="ij-anime-entry-tags">{[...new Set(item.genres)].map(g=><button key={g} type="button" aria-pressed={genre===g.trim()} onClick={()=>chooseGenre(genre===g.trim()?"":g.trim())}>#{g}</button>)}</div>}
      {progress&&<div className="ij-anime-progress"><span>观看进度 <b>{progress.label}</b></span>{progress.percent!==null&&<progress max={100} value={progress.percent} aria-label="观看进度百分比"/>}</div>}
     </div>
    </article>;})}
  </div>}
  {pages>1&&<nav className="ij-anime-pagination" aria-label="番剧分页"><button type="button" disabled={activePage<=1} onClick={()=>setPage(activePage-1)}>上一页</button><span>{activePage} / {pages}</span><button type="button" disabled={activePage>=pages} onClick={()=>setPage(activePage+1)}>下一页</button></nav>}
 </div>;
}
