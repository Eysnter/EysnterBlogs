import React,{useEffect,useState} from "react";
import {ChatApi,errorText,type ChatIdentity,type ChatMessage} from "./chat-api";
import {Avatar,Icon,Modal} from "./chat-ui";
import "./chat-message-activity.css";
type ActivityPerson={identity:ChatIdentity;day:string|null;own:boolean};
type ActivityGroup={total:number;hidden:number;more:number;items:ActivityPerson[]};
type MessageActivity={message_id:number;readers:ActivityGroup|null;reactions:(ActivityGroup&{emoji:string})[];more_reactions:boolean};
export type ActivityTab="read"|"reactions";
export type ActivityTarget={message:ChatMessage;tab:ActivityTab};
const groupCount=(g:ActivityGroup|null|undefined)=>Math.max(0,g?.total||0);
function ActivityList({group,empty,reader=false}:{group:ActivityGroup;empty:string;reader?:boolean}){
 return <div className="ec-activity-list">{group.items.map(person=><div className="ec-activity-person" key={person.identity.id}><Avatar identity={person.identity} size={36}/><div><strong>{person.identity.nickname}{person.own&&<small> · 你</small>}</strong>{person.day&&<small>{reader?"最后已读进度日期":"回应日期"} · {person.day}</small>}</div></div>)}
 {group.hidden>0&&<p className="ec-activity-private">还有 {group.hidden} 位成员的身份未公开或已不可见</p>}{group.more>0&&<p className="ec-activity-private">另有 {group.more} 位公开成员未在本次显示</p>}{group.total===0&&<div className="ec-activity-empty">{empty}</div>}</div>
}
export function ChatMessageActivity({api,message,token,initialTab,own,onClose}:{api:ChatApi;message:ChatMessage;token:string;initialTab:ActivityTab;own:boolean;onClose:()=>void}){
 const [tab,setTab]=useState<ActivityTab>(own?initialTab:"reactions"),[data,setData]=useState<MessageActivity|null>(null),[error,setError]=useState(""),[attempt,setAttempt]=useState(0);
 useEffect(()=>{const controller=new AbortController();setData(null);setError("");api.request<MessageActivity>("/rooms/"+message.room_id+"/messages/"+message.id+"/activity",token,{signal:controller.signal})
 .then(result=>{if(!controller.signal.aborted){if(result?.message_id!==message.id||!Array.isArray(result.reactions))throw Error("无法确认消息详情");setData(result)}}).catch(e=>{if(!controller.signal.aborted)setError(errorText(e))});return()=>controller.abort()},[api,token,message.id,message.room_id,attempt]);
 const reactions=(data?.reactions||[]).reduce((n,g)=>n+groupCount(g),0);
 return <Modal title="消息互动" subtitle="只有公开成员名录中的当前成员才显示姓名；其余仅计数。时间仅显示日期。" onClose={onClose} className="ec-activity-modal"><div className="ec-activity-tabs" role="group" aria-label="互动类型">{own&&<button className={tab==="read"?"is-selected":""} aria-pressed={tab==="read"} onClick={()=>setTab("read")}><Icon name="check" size={16}/>已读 <b>{data?groupCount(data.readers):"…"}</b></button>}<button className={tab==="reactions"?"is-selected":""} aria-pressed={tab==="reactions"} onClick={()=>setTab("reactions")}><Icon name="emoji" size={16}/>回应 <b>{data?reactions:"…"}</b></button></div>
 <div className="ec-activity-content" aria-live="polite">{error?<div className="ec-activity-empty"><p role="alert">{error}</p><button className="ec-outline" onClick={()=>setAttempt(n=>n+1)}>重新获取</button></div>:!data?<div className="ec-activity-empty" role="status">正在获取互动详情…</div>:tab==="read"?(data.readers?<ActivityList group={data.readers} reader empty="还没有其他成员读到这条消息"/>:<div className="ec-activity-empty">仅消息发送者可以查看已读详情。</div>):data.reactions.length?data.reactions.map(group=><section key={group.emoji} className="ec-activity-section"><h3><span>{group.emoji}</span> <span>{group.total} 位回应</span></h3><ActivityList group={group} empty="暂无回应"/></section>):<div className="ec-activity-empty">还没有回应这条消息</div>}{tab==="reactions"&&data?.more_reactions&&<p className="ec-activity-private">另有未展示的回应类型</p>}</div><footer className="ec-activity-foot"><button type="button" className="ec-outline" onClick={()=>setAttempt(n=>n+1)} disabled={!data&&!error}><Icon name="refresh" size={14}/>刷新</button></footer></Modal>
}
