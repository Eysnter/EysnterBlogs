import React,{useEffect,useRef,useState} from "react";
import {ChatApi,ChatApiError,errorText,type ChatHistory,type ChatMessage} from "./chat-api";
import {Icon,Modal} from "./chat-ui";
import {parseChatShare} from "./chat-rich";
import "./chat-history-search.css";

type Filters={q:string;nickname:string;start_date:string;end_date:string};
type ContextPage={target_id:number;items:ChatMessage[]};
type Props={api:ChatApi;roomId:number;token?:string;loadedIds?:number[];onLocate:(m:ChatMessage)=>void;onClose:()=>void};
const EMPTY:Filters={q:"",nickname:"",start_date:"",end_date:""};
const MIN_DATE="1970-01-01",MAX_DATE="2099-12-31";
const timestamp=new Intl.DateTimeFormat("zh-CN",{timeZone:"Etc/GMT-8",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
const dateText=(s:string)=>Number.isFinite(Date.parse(s))?timestamp.format(new Date(s)):"时间未知";
function preview(m:ChatMessage){
 if(m.retracted_at)return "消息已撤回";
 if(m.text){const share=parseChatShare(m.text);return share?`[分享] ${share.title}`:m.text}
 if(m.poll)return `[投票] ${m.poll.question}`;
 const media=m.attachments?.length?m.attachments:m.attachment?[m.attachment]:[];
 if(media.length){const first=media[0],kind=({image:"图片",sticker:"贴纸",audio:"语音",video:"视频",file:"文件"} as const)[first.kind||"image"];return `[${kind}]${media.length>1?` · ${media.length} 项`:""}${first.kind==="file"&&first.name?` ${first.name}`:""}`}
 return "消息";
}
function validDay(value:string){
 if(!value)return true;
 if(!/^\d{4}-\d{2}-\d{2}$/.test(value)||value<MIN_DATE||value>MAX_DATE)return false;
 const date=new Date(value+"T00:00:00Z");return Number.isFinite(date.valueOf())&&date.toISOString().slice(0,10)===value;
}
function filterError(f:Filters){
 if(!validDay(f.start_date)||!validDay(f.end_date))return "请选择 1970–2099 年间的有效日期。";
 if(f.start_date&&f.end_date&&f.start_date>f.end_date)return "开始日期不能晚于结束日期。";
 return "";
}
const visibleItems=(items:ChatMessage[],room:number,includeRetracted=false)=>items.filter(m=>m.room_id===room&&Number.isSafeInteger(m.id)&&m.id>0&&!!m.author&&(includeRetracted||!m.retracted_at));

export default function ChatHistorySearch({api,roomId,token,loadedIds=[],onLocate,onClose}:Props){
 const [filters,setFilters]=useState<Filters>(EMPTY),[submitted,setSubmitted]=useState(false),[results,setResults]=useState<ChatMessage[]>([]),[next,setNext]=useState<number|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const [target,setTarget]=useState<ChatMessage|null>(null),[context,setContext]=useState<ContextPage|null>(null),[contextError,setContextError]=useState("");
 const controller=useRef<AbortController|null>(null),targetRef=useRef<HTMLElement|null>(null);const scope=`${roomId}:${token||""}`,scopeRef=useRef(scope);scopeRef.current=scope;
 function reset(){controller.current?.abort();controller.current=null;setSubmitted(false);setResults([]);setNext(null);setBusy(false);setError("");setTarget(null);setContext(null);setContextError("")}
 useEffect(()=>{setFilters(EMPTY);reset();return()=>controller.current?.abort()},[scope]);
 useEffect(()=>{if(context&&context.target_id===target?.id){targetRef.current?.focus({preventScroll:true});targetRef.current?.scrollIntoView({block:"center",behavior:"auto"})}},[context,target?.id]);
 const validation=filterError(filters),canSearch=!validation&&Object.values(filters).some(v=>v.trim().length>0)&&roomId>0;
 function change(key:keyof Filters,value:string){reset();setFilters(p=>({...p,[key]:value}))}
 function begin(){controller.current?.abort();const current=new AbortController();controller.current=current;setBusy(true);return current}
 const active=(c:AbortController)=>controller.current===c&&!c.signal.aborted&&scopeRef.current===scope;
 function end(c:AbortController){if(active(c)){controller.current=null;setBusy(false)}}
 async function search(more=false){
  if(!canSearch||busy||more&&next===null)return;
  const c=begin();setError("");setTarget(null);setContext(null);setContextError("");setSubmitted(true);
  if(!more){setResults([]);setNext(null)}
  const params=new URLSearchParams({limit:"40"});for(const [k,v] of Object.entries(filters))if(v.trim())params.set(k,v.trim());if(more&&next!==null)params.set("before",String(next));
  try{
   const data=await api.request<ChatHistory>(`/rooms/${roomId}/messages?${params}`,token,{signal:c.signal});if(!active(c))return;
   const incoming=visibleItems(data.items||[],roomId).sort((a,b)=>b.id-a.id);
   setResults(prev=>[...new Map([...(more?prev:[]),...incoming].map(m=>[m.id,m])).values()].sort((a,b)=>b.id-a.id));
   const cursor=data.next_before;setNext(data.has_more&&cursor!==null&&Number.isSafeInteger(cursor)&&cursor>0&&(!more||next!==null&&cursor<next)?cursor:null);
  }catch(e){if(active(c)){if(e instanceof ChatApiError&&(e.status===401||e.status===403)){setResults([]);setNext(null)}setError(errorText(e))}}finally{end(c)}
 }
 async function viewContext(m:ChatMessage){
  if(m.room_id!==roomId||busy)return;
  // Only jump within a continuous, already-loaded timeline. Never insert a distant
  // search result into the live timeline or let a read receipt skip its neighbours.
  if(loadedIds.includes(m.id)){onLocate(m);return}
  const c=begin();setTarget(m);setContext(null);setContextError("");
  try{
   const data=await api.request<ContextPage>(`/rooms/${roomId}/messages/${m.id}/context`,token,{signal:c.signal});if(!active(c))return;
   const items=visibleItems(data.items||[],roomId,true).sort((a,b)=>a.id-b.id);
   if(data.target_id!==m.id||!items.some(row=>row.id===m.id))throw new Error("没有找到这条消息的上下文。");
   setContext({target_id:m.id,items});
  }catch(e){if(active(c)){if(e instanceof ChatApiError&&(e.status===401||e.status===403)){setResults([]);setNext(null);setTarget(null);setContext(null);setError(errorText(e))}else setContextError(errorText(e))}}finally{end(c)}
 }
 function back(){controller.current?.abort();controller.current=null;setTarget(null);setContext(null);setContextError("");setBusy(false)}
 const renderMessage=(m:ChatMessage,isContext=false)=>{
  const selected=isContext&&m.id===target?.id;
  return <article key={m.id} className="ec-history-search-card" data-search-target={selected?"true":undefined} ref={selected?targetRef:undefined} tabIndex={selected?-1:undefined}>
   <div className="ec-history-search-meta"><b>{m.author.nickname}</b><time dateTime={m.created_at}>{dateText(m.created_at)}</time>{selected&&<span className="ec-history-search-badge">定位消息</span>}</div>
   <p>{preview(m)}</p>
   {!isContext&&<button className="ec-outline" type="button" disabled={busy} onClick={()=>void viewContext(m)}>在会话中查看</button>}
  </article>;
 };
 return <Modal title="搜索历史消息" subtitle="翻一翻岛上的旧故事，按内容、岛民或日期寻找" className="ec-history-search" onClose={onClose}>
  {target?<>
   <div className="ec-history-context-head"><button type="button" className="ec-outline" onClick={back} aria-label="返回搜索结果">← 返回搜索结果</button><small>当前房间 · 定位消息前后各最多 15 条</small></div>
   <div className="ec-history-context ec-search-results" aria-label="消息上下文" aria-busy={busy}>
    {busy?<p role="status" className="ec-history-empty">正在寻找消息的上下文…</p>:contextError?<div className="ec-history-empty"><p className="ec-error" role="alert">{contextError}</p><button type="button" className="ec-outline" onClick={()=>void viewContext(target)}>重试</button></div>:context?.items.map(m=>renderMessage(m,true))}
   </div>
  </>:<>
   <form className="ec-history-search-form" onSubmit={e=>{e.preventDefault();void search()}}>
    <label className="ec-field">关键词<input type="search" value={filters.q} maxLength={100} onChange={e=>change("q",e.target.value)} placeholder="搜索当前房间的聊天内容" autoFocus/></label>
    <label className="ec-field">茶友昵称<input value={filters.nickname} maxLength={40} onChange={e=>change("nickname",e.target.value)} placeholder="所有茶友"/></label>
    <label className="ec-field">开始日期<input type="date" value={filters.start_date} min={MIN_DATE} max={MAX_DATE} onChange={e=>change("start_date",e.target.value)}/></label>
    <label className="ec-field">结束日期<input type="date" value={filters.end_date} min={MIN_DATE} max={MAX_DATE} onChange={e=>change("end_date",e.target.value)}/></label>
    <p className="ec-history-search-tip">任意一项即可搜索；日期按北京时间（UTC+8），包含开始与结束日。</p>
    <div className="ec-history-search-actions"><button className="ec-outline" type="button" onClick={()=>{setFilters(EMPTY);reset()}}>清空筛选</button><button className="ec-primary" type="submit" disabled={!canSearch||busy}><Icon name="search" size={16}/>搜索</button></div>
   </form>
   {validation&&<p role="alert" className="ec-error">{validation}</p>}{error&&<p role="alert" className="ec-error">{error}</p>}
   <div className="ec-search-results" aria-label="历史搜索结果" aria-busy={busy}>
    {results.map(m=>renderMessage(m))}
    {!results.length&&!error&&<div className="ec-history-empty"><Icon name="search" size={25}/><strong>{busy?"正在寻找历史消息…":submitted?"没有匹配的消息":"输入关键词、昵称或日期"}</strong><small>{submitted&&!busy?"试试更宽的日期范围或其他关键词。":"只查看当前房间可公开读取的记录，不会发送任何消息。"}</small></div>}
   </div>
   {submitted&&results.length>0&&<div className="ec-history-search-footer"><small role="status">已找到 {results.length} 条{next?"，还有更早的结果":""}</small>{next!==null&&<button type="button" className="ec-outline" onClick={()=>void search(true)} disabled={busy}>{busy?"加载中…":"加载更多历史结果"}</button>}</div>}
  </>}
 </Modal>
}