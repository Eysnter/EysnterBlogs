import React,{useEffect,useState} from "react";
import {ChatApi,errorText} from "./chat-api";
import {diaryBadges,prettyCount,shiftUtcDay,utcDay,type DiaryPayload,type DiaryStats} from "./chat-diary";
import "./chat-profile.css";
import "./chat-diary.css";

type Props={token:string;roomId:number;apiBase?:string};
function JournalCalendar({stats}:{stats:DiaryStats}){
 const max=Math.max(1,...stats.timeline.map(x=>x.messages));
 const hoursMax=Math.max(1,...stats.hours.map(x=>x.messages));
 return <section className="ec-diary-card"><h4>每日足迹 <small>UTC</small></h4>
 <div className="ec-prof-calendar ec-diary-calendar" aria-label="每日消息热力统计">{stats.timeline.map(x=><span key={x.date} data-zero={!x.messages} style={{opacity:x.messages?.3+.7*x.messages/max:1}} title={x.date+" · "+x.messages+" 条"} aria-label={x.date+" "+x.messages+" 条消息"}/>)}</div>
 {stats.timeline.length>0&&<div className="ec-diary-axis"><span>{stats.timeline[0].date.slice(5)}</span><span>{stats.timeline.at(-1)?.date.slice(5)}</span></div>}
 <h4>茶室一日 <small>按 UTC 时段</small></h4>
 <div className="ec-prof-bars" aria-label="24小时消息分布">{stats.hours.map(x=><div key={x.hour} title={x.hour+":00 · "+x.messages+" 条"} aria-label={x.hour+"点 "+x.messages+" 条"}><i style={{height:(x.messages?Math.max(5,x.messages/hoursMax*100):0)+"%"}}/></div>)}</div>
 <div className="ec-prof-houraxis"><span>00:00</span><span>12:00</span><span>23:00</span></div>
 <div className="ec-diary-dayparts"><div><span aria-hidden="true">☀</span><small>早安 · 05–08 时</small><strong>{prettyCount(stats.early_messages)}</strong></div><div><span aria-hidden="true">☾</span><small>夜猫 · 23–04 时</small><strong>{prettyCount(stats.night_messages)}</strong></div></div>
 </section>
}
function JournalContent({stats,personal}:{stats:DiaryStats;personal:boolean}){
 const badges=diaryBadges(stats);
 return <div className="ec-diary-flow">
 <div className="ec-diary-hero" aria-label="本期消息概览"><div><small>{personal?"我的手账":"岛屿茶室"} · 本期记录</small><strong>{prettyCount(stats.messages)} <small>条消息</small></strong><span>{stats.active_days>0?stats.active_days+" 个活跃日":"本期尚无发言"}</span></div><div className="ec-diary-hero-stamp" aria-hidden="true">茶<br/>记</div></div>
 <div className="ec-prof-metrics ec-diary-metrics">{([[personal?"字符":"参与茶友",personal?stats.characters:stats.active_users],["图片",stats.images],["贴纸",stats.stickers],["活跃日",stats.active_days]] as const).map(([label,n])=><div key={label}><span>{label}</span><strong>{prettyCount(n)}</strong></div>)}</div>
 <JournalCalendar stats={stats}/>
 <section className="ec-diary-card"><h4>荣誉贴纸 <small>{personal?"仅自己":"本房间总足迹"}</small></h4>{badges.length?<div className="ec-diary-stamps">{badges.map(t=><div key={t.title}><span aria-hidden="true">{t.symbol}</span><b>{t.title}</b><small>{t.description}</small></div>)}</div>:<p className="ec-muted">当前日期范围暂无足迹，留下第一条消息吧。</p>}</section>
 <section className="ec-diary-card"><h4>热门表情 <small>{personal?"送出的回应":"房间回应"}</small></h4>{stats.top_reactions===undefined?<p className="ec-muted">统计暂未提供表情明细</p>:stats.top_reactions.length===0?<p className="ec-muted">本期暂无表情回应</p>:<div className="ec-diary-reactions">{stats.top_reactions.map(x=><div key={x.emoji}><span>{x.emoji}</span><b>{prettyCount(x.count)}</b></div>)}</div>}</section>
 {!personal&&<section className="ec-diary-card"><h4>活跃榜 <small>按消息数</small></h4>{stats.leaders?.length?<ol className="ec-diary-leaders">{stats.leaders.map((x,i)=><li key={x.identity.id}><span className="ec-diary-rank" data-rank={i+1}>{String(i+1).padStart(2,"0")}</span><span className="ec-diary-leader-name">{x.identity.nickname}{i===0&&<small>本期活跃章</small>}</span><b>{prettyCount(x.messages)} 条</b></li>)}</ol>:<p className="ec-muted">本期暂无可展示的成员足迹</p>}</section>}
 <details className="ec-diary-card ec-diary-more"><summary>更多真实互动数据</summary><dl>{([["字符",stats.characters],["发出回复",stats.replies_sent],["收到回复",stats.replies_received],["送出回应",stats.reactions_given],["收到回应",stats.reactions_received]] as const).map(([label,n])=><div key={label}><dt>{label}</dt><dd>{prettyCount(n)}</dd></div>)}</dl></details>
 </div>
}
export default function ChatRoomDiary({token,roomId,apiBase}:Props){
 const today=utcDay();const [period,setPeriod]=useState(30),[end,setEnd]=useState(today),[personal,setPersonal]=useState(false),[revision,setRevision]=useState(0);
 const query="/profile/stats?room_id="+roomId+"&days="+period+"&end_date="+end;
 const [result,setResult]=useState<{key:string;data:DiaryPayload}|null>(null),[error,setError]=useState<{key:string;message:string}|null>(null);
 const key=roomId+"|"+token+"|"+query+"|"+revision;
 useEffect(()=>{
  const abort=new AbortController();setResult(null);setError(null);
  if(token&&roomId>0)new ChatApi(apiBase).request<DiaryPayload>(query,token,{signal:abort.signal}).then(data=>{
   if(abort.signal.aborted)return;
   if(!data?.room||!data?.self||!Array.isArray(data.room.timeline)||!Array.isArray(data.self.timeline)||!Array.isArray(data.room.hours)||!Array.isArray(data.self.hours))throw Error("统计结果格式不完整");
   setResult({key,data});
  }).catch(e=>{if(!abort.signal.aborted)setError({key,message:errorText(e)})});
  return()=>abort.abort();
 },[key,query,apiBase,token,roomId]);
 const data=result?.key===key?result.data:null;
 const fault=error?.key===key?error.message:null;
 return <section className="ec-prof ec-diary" aria-label="茶室手账统计"><header className="ec-diary-heading"><div><span>ISLAND DIARY</span><h3>茶室手账</h3><small>记录真实足迹 · 本房间</small></div><span className="ec-diary-seal" aria-hidden="true">✦</span></header>
 <div className="ec-prof-switch" role="group" aria-label="统计周期">{[1,7,30,90].map(n=><button key={n} type="button" aria-pressed={period===n} onClick={()=>setPeriod(n)}>{n===1?"单日":n+" 天"}</button>)}</div>
 <label className="ec-diary-date"><span>截止日期（UTC）</span><div><button type="button" aria-label="前一周期" disabled={end==="1970-04-01"} onClick={()=>setEnd(shiftUtcDay(end,-period))}>‹</button><input type="date" aria-label="截止日期" min="1970-04-01" max={today} value={end} onChange={e=>{const v=e.target.value;if(v&&v<=today&&v>="1970-04-01")setEnd(v)}}/><button type="button" aria-label="后一周期" disabled={end>=today} onClick={()=>setEnd(shiftUtcDay(end,period))}>›</button></div><button type="button" className="ec-diary-today" onClick={()=>setEnd(today)}>回到今天</button></label>
 <div className="ec-prof-switch" role="group" aria-label="统计对象"><button type="button" aria-pressed={!personal} onClick={()=>setPersonal(false)}>房间</button><button type="button" aria-pressed={personal} onClick={()=>setPersonal(true)}>我的足迹</button></div>
 {data?<><p className="ec-diary-range">{data.room.start_date||data.room.timeline[0]?.date} 至 {data.room.end_date||data.room.timeline.at(-1)?.date} · UTC</p><JournalContent stats={personal?data.self:data.room} personal={personal}/></>:fault?<div role="alert" className="ec-diary-card"><p className="ec-error">{fault}</p><button type="button" className="ec-outline" onClick={()=>setRevision(n=>n+1)}>重新加载</button></div>:<p className="ec-muted" role="status">{roomId>0&&token?"正在读取真实茶室记录…":"请进入房间并登录后查看记录"}</p>}
 </section>
}
