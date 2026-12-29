import ChatRoomDiary from "./ChatRoomDiary";
import React,{useEffect,useRef,useState} from "react";
import ChatAvatarCrop,{type AvatarCrop} from "./ChatAvatarCrop";
import {Modal} from "./chat-ui";
import {ChatApi,CHAT_AVATARS,errorText,safeAvatarURL,type ChatIdentity,type ChatMessage} from "./chat-api";
import "./chat-profile.css";
type Stats={messages:number;characters:number;images:number;active_users:number;replies_sent:number;replies_received:number;reactions_given:number;reactions_received:number;active_days:number;timeline:{date:string;messages:number}[];hours:{hour:number;messages:number}[];leaders?:{identity:ChatIdentity;messages:number}[]};
type Profile={identity:ChatIdentity;passport_marker?:{kind:string;verified_badge:boolean;moderator_here:boolean}|null;bio:string;status:string;availability:"online"|"away"|"busy";badge:string;badge_color:string;website_url?:string|null;source_avatar_available?:boolean;stats?:Stats};
type Base={token:string;roomId:number;apiBase?:string};
const safePublicWebsite=(value?:string|null)=>{try{const url=new URL(value||"");return ["https:","http:"].includes(url.protocol)&&!url.username&&!url.password?url.href:undefined}catch{return undefined}};
const statusNames={online:"在线",away:"暂离",busy:"忙碌"};
function isStats(value:unknown):value is Stats{
 if(!value||typeof value!=="object")return false;
 const v=value as Stats;
 return [v.messages,v.characters,v.images,v.active_users,v.replies_sent,v.replies_received,v.reactions_given,v.reactions_received,v.active_days].every(Number.isFinite)&&Array.isArray(v.timeline)&&v.timeline.every(x=>x&&typeof x.date==="string"&&Number.isFinite(x.messages))&&Array.isArray(v.hours)&&v.hours.every(x=>x&&Number.isFinite(x.hour)&&Number.isFinite(x.messages));
}
function isProfile(value:unknown):value is Profile{
 if(!value||typeof value!=="object")return false;const v=value as Profile;
 return !!v.identity&&Number.isSafeInteger(v.identity.id)&&v.identity.id>0&&typeof v.identity.nickname==="string"&&typeof v.identity.role==="string"&&[v.bio,v.status,v.badge,v.badge_color].every(x=>typeof x==="string")&&Object.hasOwn(statusNames,v.availability)&&(!v.stats||isStats(v.stats));
}
function useFetch<T>(token:string,path:string,apiBase:string|undefined,validate?:(v:unknown)=>v is T){
 const [data,setData]=useState<T|null>(null),[error,setError]=useState("");
 useEffect(()=>{let active=true;const abort=new AbortController();setData(null);setError("");if(token&&path)new ChatApi(apiBase).request<T>(path,token,{signal:abort.signal}).then(v=>{if(active){if(validate&&!validate(v))throw Error("资料服务返回的数据不完整，请稍后重试。");setData(v)}}).catch(e=>{if(active)setError(errorText(e))});return()=>{active=false;abort.abort()}},[token,path,apiBase,validate]);
 return {data,error,setData};
}
function Head({profile,hideDetails=false,previewAvatar}:{profile:Profile;hideDetails?:boolean;previewAvatar?:string}){
 const avatar=previewAvatar||safeAvatarURL(profile.identity.avatar_url);
 const [failed,setFailed]=useState(false);useEffect(()=>setFailed(false),[avatar]);
 return <div className="ec-prof-head"><div className="ec-prof-avatar">{avatar&&!failed?<img src={avatar} alt="" referrerPolicy="no-referrer" onError={()=>setFailed(true)}/>:<span>{[...profile.identity.nickname][0]||"?"}</span>}<i data-status={profile.availability}/></div><div><strong>{profile.identity.nickname}</strong><div className="ec-prof-badges"><span>{profile.identity.role==="admin"?"站主":profile.identity.role==="guest"?"访客":"成员"}</span>{profile.passport_marker?.verified_badge===true&&<span title="由站主授予的独立身份认证" data-badge="blue">站主认证</span>}{profile.passport_marker?.moderator_here===true&&<span data-badge="mint">本房间版主</span>}{profile.badge&&<span data-badge={profile.badge_color}>{profile.badge}</span>}</div><small>{statusNames[profile.availability]} {profile.status&&"· "+profile.status}</small></div>{!hideDetails&&profile.bio&&<p>{profile.bio}</p>}{!hideDetails&&safePublicWebsite(profile.website_url)&&<a className="ec-prof-website" href={safePublicWebsite(profile.website_url)} target="_blank" rel="noopener noreferrer">{safePublicWebsite(profile.website_url)}</a>}</div>
}
function Activity({stats}:{stats:Stats}){
 const max=Math.max(1,...stats.timeline.map(v=>v.messages)),hourMax=Math.max(1,...stats.hours.map(v=>v.messages));
 const metrics=[["消息",stats.messages],["字符",stats.characters],["图片",stats.images],["活跃日",stats.active_days],["回复发出",stats.replies_sent],["收到回复",stats.replies_received],["表情送出",stats.reactions_given],["收到表情",stats.reactions_received]] as const;
 return <div className="ec-prof-activity"><div className="ec-prof-metrics">{metrics.map(([label,n])=><div key={label}><span>{label}</span><strong>{n.toLocaleString()}</strong></div>)}</div><h4>每日活跃</h4><div className="ec-prof-calendar">{stats.timeline.map(v=><span key={v.date} title={v.date+" · "+v.messages+" 条消息"} aria-label={v.date+" "+v.messages+" 条消息"} style={{opacity:v.messages ? .3+.7*v.messages/max : 1}} data-zero={!v.messages}/>)}</div><h4>活跃时段 <small>UTC</small></h4><div className="ec-prof-bars">{stats.hours.map(v=><div key={v.hour} title={v.hour+":00 · "+v.messages+" 条"} aria-label={v.hour+"点 "+v.messages+" 条"}><i style={{height:(v.messages?Math.max(5,v.messages/hourMax*100):0)+"%"}}/></div>)}</div><div className="ec-prof-houraxis"><span>00:00</span><span>12:00</span><span>23:00</span></div></div>
}
function Pending({error}:{error:string}){return <p className={error?"ec-error":"ec-muted"}>{error||"正在加载真实记录…"}</p>}
export function ChatUserProfileCard({token,userId,roomId,apiBase,renderActions}:Base&{userId:number;renderActions?:(identity:ChatIdentity)=>React.ReactNode}){
 const {data,error}=useFetch<Profile>(token,"/profile/users/"+userId+"?room_id="+roomId,apiBase,isProfile);
 return <section className="ec-prof">{data?<><Head profile={data}/>{data.identity.id===userId&&renderActions?.(data.identity)}{data.stats&&<><h3>近 30 天 · 本房间</h3><Activity stats={data.stats}/></>}</>:<Pending error={error}/>}</section>
}
export function ChatRoomStats(props:Base){return <ChatRoomDiary {...props}/>;}
function Records({token,roomId,apiBase}:Base){
 const [before,setBefore]=useState<number|null>(null);
 const [rows,setRows]=useState<ChatMessage[]>([]);
 const {data,error}=useFetch<{items:ChatMessage[];next_before:number|null}>(token,"/profile/records?room_id="+roomId+(before?"&before="+before:""),apiBase);
 useEffect(()=>{setRows([]);setBefore(null)},[token,roomId]);
 useEffect(()=>{if(data)setRows(old=>[...old,...data.items.filter(v=>!old.some(x=>x.id===v.id))])},[data]);
 return <div className="ec-prof-records">{rows.map(m=><div key={m.id}><small>{new Date(m.created_at).toLocaleString("zh-CN")}</small><p>{m.text||"图片消息"}</p></div>)}{!data&&!rows.length?<Pending error={error}/>:null}{data&&!rows.length&&<p className="ec-muted">暂无个人发言</p>}{data?.next_before&&<button className="ec-outline" onClick={()=>setBefore(data.next_before)}>加载更多</button>}</div>
}
export default function ChatProfilePanel({token,identity,roomId,apiBase,onIdentityChange,compact=false}:Base&{identity:ChatIdentity;onIdentityChange?:(identity:ChatIdentity)=>void;compact?:boolean}){
 const path="/profile/me?room_id="+roomId;
 const {data,error,setData}=useFetch<Profile>(token,path,apiBase,isProfile);
 const [draft,setDraft]=useState<Profile|null>(null),[busy,setBusy]=useState(false),[notice,setNotice]=useState(""),[tab,setTab]=useState<"summary"|"edit"|"stats"|"records">(compact?"summary":"edit");
 const [crop,setCrop]=useState<AvatarCrop|null>(null),[cropOpen,setCropOpen]=useState(false),[previewOpen,setPreviewOpen]=useState(false);
 const scope=useRef({token,roomId,apiBase});scope.current={token,roomId,apiBase};
 useEffect(()=>{setDraft(data);setCrop(null)},[data]);
 useEffect(()=>{setCropOpen(false);setPreviewOpen(false);setBusy(false);setNotice("")},[token,roomId,apiBase]);
 async function save(useSourceAvatar=false){
  if(!draft||busy)return;const captured={token,roomId,apiBase},current=()=>scope.current.token===captured.token&&scope.current.roomId===captured.roomId&&scope.current.apiBase===captured.apiBase;
  setBusy(true);setNotice("");
  try{
   const body={nickname:draft.identity.nickname,...(useSourceAvatar?{use_source_avatar:true}:crop?{avatar_image:crop.base64}:draft.identity.avatar_url!==data?.identity.avatar_url?{avatar_url:draft.identity.avatar_url}:{}),status:draft.status,bio:draft.bio,availability:draft.availability,...("website_url" in draft?{website_url:draft.website_url||null}:{})};
   const saved=await new ChatApi(apiBase).request<Profile>(path,token,{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
   if(!isProfile(saved)||saved.identity.id!==identity.id)throw Error("资料服务返回的数据不完整，请稍后重试。");
   if(!current())return;setCrop(null);setData(saved);onIdentityChange?.(saved.identity);setNotice("资料已保存");if(compact)setTab("summary")
  }catch(e){if(current())setNotice(errorText(e))}finally{if(current())setBusy(false)}
 }
 return <section className="ec-prof"><h3>我的资料</h3>{data?<Head profile={data} hideDetails={compact}/>:<Pending error={error}/>}
  <div className="ec-prof-switch">{(compact?["summary","edit","stats","records"] as const:["edit","stats","records"] as const).map(v=><button key={v} type="button" aria-pressed={tab===v} onClick={()=>setTab(v)}>{({summary:"资料",edit:"编辑资料",stats:"活跃",records:"记录"})[v]}</button>)}</div>
  {tab==="summary"&&data?<><dl className="ec-personal-info ec-personal-public-summary"><div><dt>昵称</dt><dd>{data.identity.nickname}</dd></div><div><dt>状态</dt><dd>{statusNames[data.availability]}{data.status&&" · "+data.status}</dd></div><div><dt>个人简介</dt><dd>{data.bio||"未设置简介"}</dd></div>{"website_url" in data&&<div><dt>个人主页</dt><dd>{safePublicWebsite(data.website_url)?<a href={safePublicWebsite(data.website_url)} target="_blank" rel="noopener noreferrer">{safePublicWebsite(data.website_url)}</a>:"未设置主页"}</dd></div>}</dl><button className="ec-outline" type="button" onClick={()=>setPreviewOpen(true)}>预览公开名片</button>{notice&&<p role="status">{notice}</p>}</>:tab==="stats"?<ChatRoomStats {...{token,roomId,apiBase}}/>:tab==="records"?<Records key={token+roomId} {...{token,roomId,apiBase}}/>:draft&&<>
   <form className="ec-prof-form" onSubmit={e=>{e.preventDefault();void save()}}>
    <label>昵称<input value={draft.identity.nickname} maxLength={40} readOnly={identity.role==="admin"} disabled={busy} onChange={e=>setDraft({...draft,identity:{...draft.identity,nickname:e.target.value}})}/></label>
    <fieldset className="ec-prof-avatar-field"><legend>头像</legend><div className="ec-prof-avatars">{CHAT_AVATARS.map((a,i)=><button key={a} type="button" disabled={busy} aria-label={"选择头像 "+(i+1)} aria-pressed={!crop&&draft.identity.avatar_url===a} onClick={()=>{setCrop(null);setDraft({...draft,identity:{...draft.identity,avatar_url:a}})}}><img src={a} alt=""/></button>)}</div>
     <div className="ec-prof-custom-avatar">{crop&&<img src={crop.preview} alt="待保存的新头像"/>}<button type="button" className="ec-outline" disabled={busy} onClick={()=>setCropOpen(true)}>{crop?"重新裁剪":"上传并裁剪本地头像"}</button>{crop&&<><small>裁剪完成，尚未上传</small><button type="button" className="ec-outline" disabled={busy} onClick={()=>setCrop(null)}>取消此次更换</button></>}</div>
     {draft.source_avatar_available&&<button type="button" className="ec-outline" disabled={busy} onClick={()=>void save(true)}>保存并恢复第三方头像</button>}
    </fieldset>
    <label>状态<select value={draft.availability} disabled={busy} onChange={e=>setDraft({...draft,availability:e.target.value as Profile["availability"]})}><option value="online">在线</option><option value="away">暂离</option><option value="busy">忙碌</option></select></label>
    <label>状态签名<input value={draft.status} maxLength={20} placeholder="今天的心情…" disabled={busy} onChange={e=>setDraft({...draft,status:e.target.value})}/></label>
    {"website_url" in draft&&<label>个人主页（公开，可留空）<input type="url" maxLength={512} placeholder="https://…" value={draft.website_url||""} disabled={busy} onChange={e=>setDraft({...draft,website_url:e.target.value})}/></label>}
    <label>个人简介<textarea value={draft.bio} maxLength={160} rows={3} disabled={busy} onChange={e=>setDraft({...draft,bio:e.target.value})}/></label>
    <div className="ec-avatar-actions"><button type="button" className="ec-outline" disabled={busy} onClick={()=>setPreviewOpen(true)}>预览公开名片</button><button type="submit" className="ec-primary" disabled={busy}>{busy?"保存中…":"保存资料"}</button></div>
    {notice&&<p role="status">{notice}</p>}
   </form>
  </>}
  {cropOpen&&<ChatAvatarCrop onClose={()=>setCropOpen(false)} onApply={value=>{setCrop(value);setCropOpen(false)}}/>}
  {previewOpen&&(tab==="summary"?data:draft)&&<Modal title="公开名片预览" subtitle={tab==="summary"?"这是你当前已保存的公开名片。":"仅预览尚未保存的资料，不会自动发布。"} className="ec-profile-preview-dialog" onClose={()=>setPreviewOpen(false)}><Head profile={(tab==="summary"?data:draft)!} previewAvatar={tab==="summary"?undefined:crop?.preview}/><button className="ec-outline" type="button" onClick={()=>setPreviewOpen(false)}>返回资料</button></Modal>}
 </section>
}
