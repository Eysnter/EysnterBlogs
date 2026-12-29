import React,{useEffect,useState,useCallback,useRef} from "react";
import {ChatApi,type ChatIdentity,type ChatPresence,type ChatMemberPage,errorText} from "./chat-api";
import {Avatar,Modal,Icon} from "./chat-ui";
import {isExternalMember} from "./chat-diary";
import {memberRows,memberPageView,type MemberRow,type DirectoryMode} from "./chat-directory-views";
import "./chat-members.css";
import "./chat-diary.css";

const EMPTY:ChatMemberPage={items:[],next_after:null,listed:false,choice_made:undefined};
export function useRoomMembers(api:ChatApi,roomId:number,token:string|undefined,revision:number){
 const [query,setQuery]=useState(""),[page,setPage]=useState<ChatMemberPage>(EMPTY),[preview,setPreview]=useState<ChatMemberPage>(EMPTY),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const [refresh,setRefresh]=useState(0);
 const scope=roomId+":"+(token||""),queryScope=scope+"\0"+query+"\0"+revision+"\0"+refresh;
 const activeScope=useRef(scope);activeScope.current=scope;
 const activeQuery=useRef(queryScope);activeQuery.current=queryScope;
 const moreController=useRef<AbortController|null>(null);
 const [pageScope,setPageScope]=useState(queryScope),[previewScope,setPreviewScope]=useState(scope);
 useEffect(()=>{setQuery("");setPage(EMPTY);setPreview(EMPTY);setPreviewScope(scope);setError("")},[roomId,token]);
 useEffect(()=>{
  moreController.current?.abort();
  if(!roomId){setBusy(false);return;}
  const controller=new AbortController();setBusy(true);setError("");
  const timer=window.setTimeout(()=>{api.members(roomId,token,query,undefined,controller.signal).then(p=>{
   if(!controller.signal.aborted&&activeQuery.current===queryScope){setPage(p);setPageScope(queryScope);if(!query.trim()){setPreview(p);setPreviewScope(scope)}}
  }).catch(e=>{if(!controller.signal.aborted&&activeQuery.current===queryScope){setError(errorText(e));setPage(EMPTY);setPreview(EMPTY)}}).finally(()=>{if(!controller.signal.aborted&&activeQuery.current===queryScope)setBusy(false)})},query?250:0);
  return()=>{clearTimeout(timer);controller.abort();moreController.current?.abort()};
 },[api,roomId,token,query,revision,refresh]);
 // Anonymous visitors have no authenticated socket to receive directory changes.
 // Revalidate consent periodically, and on returning to the page. Never retain
 // a withdrawn listing from a previous account or room.
 useEffect(()=>{if(!roomId||token)return;let last=Date.now();const sync=()=>{if(document.hidden||activeScope.current!==scope)return;last=Date.now();setPreview(EMPTY);setRefresh(n=>n+1)};const visible=()=>{if(!document.hidden&&Date.now()-last>=60_000)sync()};const timer=window.setInterval(sync,60_000);document.addEventListener("visibilitychange",visible);return()=>{window.clearInterval(timer);document.removeEventListener("visibilitychange",visible)}},[roomId,token,scope]);
 const more=useCallback(async()=>{if(!roomId||!page.next_after||busy||pageScope!==queryScope)return false;const controller=new AbortController();moreController.current?.abort();moreController.current=controller;setBusy(true);setError("");try{const p=await api.members(roomId,token,query,page.next_after,controller.signal);if(controller.signal.aborted||activeQuery.current!==queryScope)return false;setPage(prev=>({...p,items:[...new Map([...prev.items,...p.items].map(x=>[x.identity.id,x])).values()]}));return true}catch(e){if(!controller.signal.aborted&&activeQuery.current===queryScope){setError(errorText(e));setPage(EMPTY);setPreview(EMPTY)};return false}finally{if(!controller.signal.aborted&&activeQuery.current===queryScope)setBusy(false)}},[api,roomId,token,query,page.next_after,busy,pageScope,queryScope]);
 const setListed=useCallback(async(listed:boolean,publicListed=false)=>{if(!token||busy)return;setBusy(true);try{await api.listMember(roomId,token,listed,listed&&publicListed);if(activeScope.current!==scope)return;setPage(p=>({...p,listed,public_listed:listed&&publicListed,choice_made:true}));setPreview(p=>({...p,listed,public_listed:listed&&publicListed,choice_made:true}));setRefresh(n=>n+1)}catch(e){if(activeScope.current===scope){setError(errorText(e));setBusy(false)}}},[api,roomId,token,busy,scope]);
 const current=pageScope===queryScope?page:EMPTY,stablePreview=previewScope===scope?preview:EMPTY;
 return {query,setQuery,page:current,preview:stablePreview,busy:busy||!!roomId&&pageScope!==queryScope&&!error,error,more,setListed,reload:()=>setRefresh(n=>n+1),scope};
}
type Directory=ReturnType<typeof useRoomMembers>;
type Props={presence:ChatPresence;directory:Directory;self?:ChatIdentity;onProfile:(id:number)=>void;onMention?:(person:ChatIdentity)=>void;compact?:boolean;showIntro?:boolean;federated?:boolean};
type Visibility="hidden"|"members"|"public";
const visibility=(p:ChatMemberPage):Visibility=>!p.listed?"hidden":p.public_listed?"public":"members";
const visibilityOptions:{value:Visibility;label:string;help:string}[]=[{value:"hidden",label:"不留名",help:"仅在实时在线时展示。"},{value:"members",label:"仅登录成员可见",help:"离线也展示，仅登录茶友可见。"},{value:"public",label:"所有访客可见",help:"离线也展示，未登录访客可查看。"}];
function VisibilityPicker({directory,initial=false}:{directory:Directory;initial?:boolean}){const p=directory.preview??directory.page;return <div className="ec-member-visibility" role="group" aria-label="离线名册可见范围">{visibilityOptions.map(o=><button key={o.value} type="button" className="ec-member-visibility-choice" aria-pressed={!initial&&visibility(p)===o.value} disabled={directory.busy} onClick={()=>void directory.setListed(o.value!=="hidden",o.value==="public")}><b>{o.label}</b><small>{o.help}</small></button>)}</div>}
export function ChatMemberIntro({directory}:{directory:Directory}){const page=directory.preview??directory.page;if(page.choice_made!==false||directory.busy||directory.error)return null;return <div className="ec-member-first-visit"><b>在这里留个名字？</b><p>在线状态照常显示，你决定离线时谁可以看到你。不展示联系方式或具体活动时间，可以随时修改。</p><VisibilityPicker directory={directory} initial/></div>}
const rowState=(r:MemberRow)=>r.state==="unknown"?"状态待确认":r.state==="online"?"在线":r.state==="away"?"今日来过 · 未在线":r.activity==="recent"?"离线 · 近期来过":"离线";
function MemberEntry({row,self,onProfile,onMention,compact=false}:{row:MemberRow;self?:ChatIdentity;onProfile:(id:number)=>void;onMention?:(person:ChatIdentity)=>void;compact?:boolean}){
 const {identity:person}=row,active=row.state==="online";
 return <div className="ec-member-entry"><button type="button" className="ec-online-person ec-member-row" disabled={!self} onClick={()=>onProfile(person.id)} aria-label={`查看${person.nickname}的资料`}><span className={"ec-online-avatar"+(active?"":" ec-member-offline")}><Avatar identity={person} size={compact?32:38}/><i/></span><span className="ec-member-copy"><b>{person.nickname}</b><small>{person.id===self?.id?"你 · ":""}{rowState(row)}{row.external?` · ${person.source_label?.slice(0,40)||person.source_site?.slice(0,40)||"互联茶友"}`:" · 本站"}</small></span></button>{self&&onMention&&person.id!==self.id&&<button className="ec-member-mention" type="button" aria-label={`提及${person.nickname}`} title="插入 @ 提及到草稿，不会发送" onClick={()=>onMention(person)}>＠</button>}</div>
}
function MemberDirectoryDialog({presence,directory,self,onClose,onProfile,onMention}:{presence:ChatPresence;directory:Directory;self?:ChatIdentity;onClose:()=>void;onProfile:(id:number)=>void;onMention?:(person:ChatIdentity)=>void}){
 const [tab,setTab]=useState<"online"|"directory">("online"),[onlyOnline,setOnlyOnline]=useState(false),[filter,setFilter]=useState(""),[page,setPage]=useState(0); const mode:DirectoryMode=tab==="directory"?"directory":onlyOnline?"online":"all";
 const pendingNext=useRef(false);
 const rows=memberRows(presence,directory.page.items,mode,filter).filter(row=>!onlyOnline||row.state==="online"),serverNext=mode!=="online"&&!!directory.page.next_after;
 const view=memberPageView(rows,page,12,serverNext);
 useEffect(()=>{setPage(0);pendingNext.current=false},[mode,onlyOnline,filter,directory.scope]);
 useEffect(()=>{if(!directory.busy&&pendingNext.current){pendingNext.current=false;setPage(p=>Math.min(p+1,Math.max(0,Math.ceil(rows.length/12)-1)))}},[directory.busy,rows.length]);
 const refresh=()=>{pendingNext.current=false;setPage(0);directory.reload()};
 const search=(value:string)=>{setFilter(value);directory.setQuery(value);};
 const next=async()=>{if(view.needsFetch){if(directory.busy)return;pendingNext.current=true;const changed=await directory.more();if(!changed)pendingNext.current=false;}else setPage(view.page+1)};
 const mention=onMention?(person:ChatIdentity)=>{onClose();onMention(person)}:undefined;
 return <Modal title="茶友名册" subtitle="看看谁在海岛停留，认识新朋友。" className="ec-member-roster-modal" onClose={onClose}>
  <div className="ec-member-roster-top"><div className="ec-member-tabs" role="group" aria-label="成员名册视图"><button type="button" className={tab==="online"?"is-active":""} aria-pressed={tab==="online"} onClick={()=>setTab("online")}>在线列表</button>{<button type="button" className={tab==="directory"?"is-active":""} aria-pressed={tab==="directory"} onClick={()=>setTab("directory")}>茶友名册</button>}</div><button type="button" className="ec-member-reload" disabled={directory.busy} onClick={refresh} aria-label="刷新茶友名册"><svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M20 8a8 8 0 1 0 .5 7M20 3v5h-5"/></svg>刷新</button></div>
  <div className="ec-member-filter" role="group" aria-label="在线状态筛选"><button type="button" aria-pressed={!onlyOnline} onClick={()=>setOnlyOnline(false)}>全部可见</button><button type="button" aria-pressed={onlyOnline} onClick={()=>setOnlyOnline(true)}>当前在线 {presence.unknown?"待确认":presence.online_count}</button></div>
  <label className="ec-member-search ec-roster-search"><Icon name="search" size={16}/><input value={filter} maxLength={40} type="search" onChange={e=>search(e.target.value)} placeholder="搜索茶友昵称" aria-label="搜索茶友"/></label>
  <div className="ec-roster-status" role="status">{directory.error?directory.error:directory.busy&&mode!=="online"?"正在翻开茶友名册…":`${rows.length} 位已加载${serverNext?"（还有更多）":""}`}</div>
  <div className="ec-roster-grid">{view.items.map(row=><MemberEntry key={row.identity.id} row={row} self={self} onProfile={id=>{onClose();onProfile(id)}} onMention={mention}/>)}{!view.items.length&&!directory.busy&&<p className="ec-empty-mini">{filter?"没有找到匹配的茶友。":mode==="online"?presence.unknown?"实时状态暂无法确认。":"还没有在线茶友。":"暂无可见茶友。"}</p>}</div>
  <div className="ec-roster-pagination"><button type="button" className="ec-outline" disabled={!view.canPrevious||directory.busy} onClick={()=>setPage(view.page-1)}>上一页</button><span>第 {view.page+1} 页</span><button type="button" className="ec-outline" disabled={!view.canNext||directory.busy} onClick={()=>void next()}>下一页</button></div>
  {self&&<div className="ec-member-visibility-settings"><b>我的离线名册可见范围</b><VisibilityPicker directory={directory}/></div>}<p className="ec-member-privacy">{self?"茶友名册仅列出本人同意向已登录成员或所有访客公开的离线成员。":"仅列出同意向所有访客公开的离线成员。"} 不显示联系方式和具体活动时间。在线由服务端确认的实时连接决定；网络断开或连接失效后为离线。「今日来过」不代表仍在线。状态待确认时不判定在线或离线。</p>
 </Modal>
}
export default function ChatMembersPanel({presence,directory,self,onProfile,onMention,compact=false,showIntro=true,federated=false}:Props){
 const [onlineOpen,setOnlineOpen]=useState(true),[offlineOpen,setOfflineOpen]=useState(true),[rosterOpen,setRosterOpen]=useState(false);
 useEffect(()=>{setRosterOpen(false)},[directory.scope]);
 const preview=directory.preview??directory.page,rows=memberRows(presence,preview.items,"all",""),live=rows.filter(r=>r.state==="online"),offline=rows.filter(r=>r.state!=="online"),split=federated||presence.items.some(isExternalMember);
 const totalLimit=compact?5:8,limit=totalLimit-(offline.length?Math.min(2,offline.length):0),local=live.filter(r=>!r.external),external=live.filter(r=>r.external);
 const localSlice=local.slice(0,Math.max(0,limit-(external.length?Math.min(2,external.length):0))),externalSlice=external.slice(0,Math.max(0,limit-localSlice.length));
 const visibleOnline=split?localSlice.length+externalSlice.length:Math.min(limit,live.length),offlineSlice=offline.slice(0,Math.max(0,totalLimit-visibleOnline));
 const member=(row:MemberRow)=><MemberEntry key={row.identity.id} row={row} self={self} onProfile={onProfile} compact={compact}/>;
 const open=()=>{directory.setQuery("");setRosterOpen(true)};const close=()=>{setRosterOpen(false);directory.setQuery("")};
 return <section className={"ec-member-directory"+(compact?" is-compact":"")} aria-label="房间成员">
 {showIntro&&self&&<ChatMemberIntro directory={directory}/>}
 <button type="button" className="ec-member-section-title" aria-expanded={onlineOpen} onClick={()=>setOnlineOpen(v=>!v)}><span>在线成员 · {presence.unknown?"状态待确认":presence.online_count}</span><span aria-hidden="true">{onlineOpen?"−":"+"}</span></button>
 {onlineOpen&&(presence.unknown?<p className="ec-empty-mini" role="status">实时连接状态暂无法确认。</p>:split?<><section className="ec-member-origin" aria-label="本站在线"><h5>本站在线 · {local.length}</h5><div className="ec-online-list">{localSlice.length?localSlice.map(member):<p className="ec-empty-mini">暂无本站在线成员</p>}</div></section><section className="ec-member-origin" aria-label="站外互联成员"><h5>站外互联{external.length?" · "+external.length:""}</h5><div className="ec-online-list">{externalSlice.length?externalSlice.map(member):<p className="ec-empty-mini">暂无已确认的站外在线成员</p>}</div><p className="ec-member-origin-note">仅显示服务端确认的实时成员。</p></section></>:<div className="ec-online-list">{live.length?live.slice(0,limit).map(member):<p className="ec-empty-mini">暂无在线成员</p>}</div>)}
 <><button type="button" className="ec-member-section-title" aria-expanded={offlineOpen} onClick={()=>setOfflineOpen(v=>!v)}><span>{presence.unknown?"已留名成员（状态待确认）":"离线成员"}</span><span aria-hidden="true">{offlineOpen?"−":"+"}</span></button>{offlineOpen&&<div className="ec-online-list">{offlineSlice.length?offlineSlice.map(member):<p className="ec-empty-mini">{directory.busy?"正在读取茶友名册…":presence.unknown?"正在确认成员状态。":self?"暂无已留名离线成员。":"暂无向所有访客公开的离线成员。"}</p>}</div>}</>
 <button type="button" className="ec-outline ec-member-open-roster" onClick={open}><Icon name="users" size={16}/>显示全部茶友 <span aria-hidden="true">→</span></button>
 {!compact&&self&&<div className="ec-member-visibility-settings"><b>离线名册可见范围</b><VisibilityPicker directory={directory}/></div>}
 {directory.error&&!compact&&<p role="alert" className="ec-empty-mini">{directory.error}</p>}
 {rosterOpen&&<MemberDirectoryDialog presence={presence} directory={directory} self={self} onClose={close} onProfile={onProfile} onMention={onMention}/>}
 </section>
}