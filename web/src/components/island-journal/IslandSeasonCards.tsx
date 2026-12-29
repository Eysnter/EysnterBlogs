import React from "react";
import {Card,Progress} from "animal-island-ui";
import {IslandIcon} from "./IslandIcon";
import {seasonalPostcard,type IslandSeason} from "./island-seasonal-time";
import type {IslandLanguage} from "./island-locale";
const seasonCopy={
 spring:{name:["春日来信","春日來信","Spring postcard","春の便り"],body:["慢一点，也能等到花开。","慢一點，也能等到花開。","Take your time; the flowers will come.","ゆっくりでも、花は咲きます。"]},
 summer:{name:["夏日来信","夏日來信","Summer postcard","夏の便り"],body:["愿日常也有一点海风。","願日常也有一點海風。","A little sea breeze for your day.","今日も、海風を少し。"]},
 autumn:{name:["秋日来信","秋日來信","Autumn postcard","秋の便り"],body:["把平凡的日子收藏起来。","把平凡的日子收藏起來。","Keep the lovely ordinary days.","何気ない日々を、宝物に。"]},
 winter:{name:["冬日来信","冬日來信","Winter postcard","冬の便り"],body:["给忙碌留一盏暖灯。","給忙碌留一盞暖燈。","Leave a warm light for yourself.","忙しい日にも、温かな灯りを。"]},
} as const;
function SeasonStamp({season}:{season:IslandSeason}){
 return <svg viewBox="0 0 48 48" className="ij-season-stamp-art" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
 {season==="spring"?<><path d="M24 37c1-13 0-15-1-21M24 29q-10 0-12-7 10-2 12 7m0 5q10-2 12-10-10 0-12 10"/><path d="M24 16q-8 1-7-6 2-4 7 0 3-6 7-3 5 7-7 9Z" fill="currentColor" stroke="none"/></>:season==="summer"?<><circle cx="24" cy="18" r="8"/><path d="M24 5v3m0 20v3M11 18H8m29 0h3M14 8l3 3m14 14 3 3M34 8l-3 3M14 28l3-3M8 36q8-5 16 0t16 0M8 41q8-5 16 0t16 0"/></>:season==="autumn"?<><path d="M10 34q1-16 25-25 2 22-14 27-8 3-11-2ZM10 39 32 14M16 32l-2-9m9 2 7-1m-6 0 1-10" fill="none"/><circle cx="36" cy="35" r="2" fill="currentColor"/></>:<><path d="M24 8v26M13 14l22 14m0-14L13 28M19 12l5 5 5-5M19 30l5-5 5 5M12 20l7-1-2-7m19 8-7-1 2-7m-19 10 7 1-2 7m19-8-7 1 2 7"/><path d="M8 39q8-3 16 0t16 0" strokeWidth="1.5"/></>}
 </svg>
}
export function IslandSeasonPostcard({now,title,signature,language,t}:{now:number;title?:string;signature?:string;language:IslandLanguage;t:(s:string)=>string}){
 const info=seasonalPostcard(new Date(now)),idx=language==="zh-TW"?1:language==="en"?2:language==="ja"?3:0;
 if(!info)return <Card pattern="app-pink" className="ij-widget-card"><div className="ij-widget-head"><IslandIcon name="sunflower" size={18}/>{title||t("问候")}</div><p className="ij-season-postcard-copy">{signature||"—"}</p></Card>;
 const copy=seasonCopy[info.season];
 return <Card pattern="app-pink" className="ij-widget-card ij-season-postcard" data-season={info.season}>
  <div className="ij-widget-head"><span className="ij-widget-head-title"><IslandIcon name="sunflower" size={18}/><span>{title||copy.name[idx]}</span></span><span className="ij-postcard-date">{String(info.month).padStart(2,"0")}.{String(info.day).padStart(2,"0")}{info.term&&" · "+info.term}</span></div>
  <div className="ij-postcard-content"><div><p className="ij-season-postcard-copy" title={copy.body[idx]}>{signature||copy.body[idx]}</p></div><div className="ij-season-stamp"><SeasonStamp season={info.season}/></div></div>
 </Card>
}
type Row={label:string;pct:number;tone:"mint"|"yellow"|"pink"|"green"};
export function IslandYearRing({year,pct,rows,t}:{year:number;pct:number;rows:Row[];t:(s:string)=>string}){
 const radius=26,circ=2*Math.PI*radius;
 return <div className="ij-season-year-body" data-year-progress={pct.toFixed(3)}>
  <div className="ij-season-year-ring" role="img" aria-label={year+" · "+t("今年进度")+" "+pct.toFixed(1)+"%"}>
   <svg viewBox="0 0 66 66" aria-hidden="true"><circle cx="33" cy="33" r={radius} className="ij-season-ring-track"/><circle cx="33" cy="33" r={radius} className="ij-season-ring-fill" strokeDasharray={circ} strokeDashoffset={circ*(1-pct/100)}/></svg>
   <span className="ij-season-ring-value"><b>{pct.toFixed(1)}%</b><small>{year}</small></span>
  </div>
  <div className="ij-season-ring-bars">{rows.map(row=><div key={row.label} className="ij-season-ring-row"><span><span>{t(row.label)}</span><b>{Math.round(row.pct)}%</b></span><Progress percent={row.pct} size="small" tone={row.tone} showInfo={false}/></div>)}</div>
 </div>
}
