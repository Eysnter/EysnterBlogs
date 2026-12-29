import React from "react";
import {IslandIcon} from "./IslandIcon";
import {skillCategoryColor,skillCategoryHref} from "./island-skill-data";
import type {IslandDedicatedData} from "./types";
import "./island-skill-redesign.css";
type Props={id:"skill-summary"|"skill-levels"|"skill-learning"|"skill-categories"|"skill-projects";data?:IslandDedicatedData["skills"];title?:string;limit?:number;isPreview?:boolean};
export function IslandSkillWidget({id,data,title,limit=5,isPreview=false}:Props){
 const titles={"skill-summary":"技能总览","skill-levels":"等级分布","skill-learning":"深耕记录","skill-categories":"技能分类","skill-projects":"代表项目"} as const;
 const icons={"skill-summary":"skills","skill-levels":"trophy","skill-learning":"clock","skill-categories":"folder","skill-projects":"projects"} as const;
 return <section className="ij-widget-card ij-skill-widget" data-skill-widget={id}><div className="ij-widget-head"><span className="ij-widget-head-title"><IslandIcon name={icons[id]} size={18}/>{title||titles[id]}</span><a href="/skills/" className="ij-widget-jump">全部 ›</a></div>
 {id==="skill-summary"?<div className="ij-skill-widget-grid"><div><strong>{data?.total??0}</strong>技能总数</div><div><strong>{data?.categories.length??0}</strong>技术领域</div><div><strong>{(data?.totalDays??0).toLocaleString("zh-CN")}</strong>累计技能天数</div><div><strong>{data?.projectCount??0}</strong>关联项目</div></div>:
 id==="skill-levels"?(data?.levels.length?<div className="ij-skill-widget-rows">{data.levels.map(l=><div className="ij-skill-widget-row" key={l.label}><span>{l.label}</span><strong>{l.count} 项</strong><i aria-hidden="true"><span style={{width:`${l.pct}%`}}/></i></div>)}</div>:<p className="ij-skill-widget-empty">暂无等级记录</p>):
 id==="skill-learning"?(data?.topLearning.length?<div className="ij-skill-widget-rows">{data.topLearning.slice(0,limit).map((sk,i)=><a className="ij-skill-widget-row" href={isPreview?"/skills/":`/skills/${sk.id}/`} key={sk.id}><span>{i+1}. {sk.name}</span><strong>{sk.days} 天</strong><i aria-hidden="true"><span style={{width:`${100*sk.days/Math.max(1,data.topLearning[0].days)}%`}}/></i></a>)}</div>:<p className="ij-skill-widget-empty">暂无已记录学习天数</p>):
 id==="skill-categories"?(data?.categories.length?<div className="ij-skill-widget-rows">{data.categories.map(c=><a className="ij-skill-widget-cat" href={skillCategoryHref(c.name)} key={c.name}><span><i className="ij-skill-domain-dot" style={{"--domain":skillCategoryColor(c.name)} as React.CSSProperties}/>{c.name}</span><strong>{c.count}</strong></a>)}</div>:<p className="ij-skill-widget-empty">暂无技能分类</p>):
 data?.projects.length?<div className="ij-skill-widget-rows">{data.projects.slice(0,limit).map((p,i)=><div key={p.name+i} className="ij-skill-widget-project"><a href={p.url||"/projects/"}>{p.name}</a>{p.desc&&<p>{p.desc}</p>}</div>)}</div>:<p className="ij-skill-widget-empty">{data?.projectCount?"关联项目详情暂未读取到":"暂无与技能关联的公开项目"}</p>}
 </section>;
}
