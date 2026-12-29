import React,{useMemo,useState} from "react";
import type {ChatMessage} from "./chat-api";
import {Modal,Icon} from "./chat-ui";
import {collectChatNotebook,NB_KINDS,NB_LABELS,notebookText} from "./chat-notebook";
import "./chat-notebook.css";
type Filter="all"|"threads"|typeof NB_KINDS[number];
type Props={roomId:number;messages:ChatMessage[];onClose:()=>void;onSelect:(m:ChatMessage)=>void;onThread:(m:ChatMessage)=>void;more:boolean;loadingOlder:boolean;onLoadOlder:()=>void};
const date=(ms:number)=>new Date(ms).toLocaleString("zh-CN",{month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hour12:false});
export function ChatNotebook({roomId,messages,onClose,onSelect,onThread,more,loadingOlder,onLoadOlder}:Props){
 const [filter,setFilter]=useState<Filter>("all"),[query,setQuery]=useState(""),[limit,setLimit]=useState(40);
 const data=useMemo(()=>collectChatNotebook(messages,roomId),[messages,roomId]);
 const q=query.trim().toLocaleLowerCase(),matches=(s:string)=>!q||s.toLocaleLowerCase().includes(q);
 const shares=data.shares.filter(x=>(filter==="all"||x.share.kind===filter)&&matches(x.share.title+" "+(x.share.description||"")+" "+x.message.author.nickname));
 const threads=data.threads.filter(x=>matches(notebookText(x.message)+" "+x.message.author.nickname));
 const count=filter==="threads"?threads.length:shares.length;
 const filters:({id:Filter;title:string;count:number})[]=[{id:"all",title:"全部分享",count:data.shares.length},...NB_KINDS.map(id=>({id,title:NB_LABELS[id],count:data.shares.filter(x=>x.share.kind===id).length})),{id:"threads",title:"近7天讨论",count:data.threads.length}];
 return <Modal title="茶室记事簿" subtitle="把聊天中的好文章、好音乐和最近讨论收进同一本手账" className="ec-notebook" onClose={onClose}>
  <p className="ec-nb-scope">仅整理当前房间已加载的可见记录，共 {data.loaded} 条消息。{more?"还可继续加载更早记录。":"已读取当前可用记录。"}</p>
  <div className="ec-nb-filters" role="group" aria-label="记事簿分类">{filters.map(f=><button type="button" aria-pressed={filter===f.id} key={f.id} onClick={()=>{setFilter(f.id);setLimit(40)}}>{f.title}<small>{f.count}</small></button>)}</div>
  <label className="ec-nb-search"><Icon name="search" size={16}/><input aria-label="筛选记事簿" placeholder="寻找标题、内容或岛民昵称" value={query} maxLength={100} onChange={e=>{setQuery(e.target.value);setLimit(40)}}/></label>
  <div className="ec-nb-results">
   {filter==="threads"?threads.slice(0,limit).map(({message,lastActivity})=><article key={message.id} className="ec-nb-card"><span className="ec-nb-kind">讨论串</span><b>{notebookText(message)}</b><small>{message.author.nickname} · {date(lastActivity)}{message.thread_reply_count? " · "+message.thread_reply_count+" 条回复":""}</small><div><button className="ec-primary" onClick={()=>onThread(message)}>展开讨论</button><button className="ec-outline" onClick={()=>onSelect(message)}>定位消息</button></div></article>):
    shares.slice(0,limit).map(({message,share})=><article key={message.id} className="ec-nb-card"><span className="ec-nb-kind">{NB_LABELS[share.kind]}</span><b>{share.title}</b>{share.description&&<p>{share.description}</p>}<small>{message.author.nickname} · {date(Date.parse(message.created_at))}</small><div><a className="ec-primary" href={share.url} target="_blank" rel="noopener noreferrer">查看页面 ↗</a><button className="ec-outline" onClick={()=>onSelect(message)}>定位消息</button></div></article>)}
   {!count&&<div className="ec-nb-empty"><span aria-hidden="true">✎</span><strong>{q?"没有匹配的记录":filter==="threads"?"暂时没有最近讨论":"这一页还没有分享卡片"}</strong><small>{more?"可以加载更多历史，再看看。":"新聊天内容会自动归档。"}</small></div>}
  </div>
  <div className="ec-nb-footer">{count>limit&&<button className="ec-outline" onClick={()=>setLimit(v=>v+40)}>显示更多已读取记录</button>}{more&&<button className="ec-outline" disabled={loadingOlder} onClick={onLoadOlder}>{loadingOlder?"正在加载…":"加载更多聊天历史"}</button>}<small aria-live="polite">当前分类 {count} 条</small></div>
 </Modal>
}
