import React,{useCallback,useEffect,useRef,useState} from "react";
import {blockScope,blockStorageKey,readBlocks,writeBlocks,changeBlock,isBlockedIdentity,MAX_CHAT_BLOCKS,CHAT_BLOCK_EVENT,type BlockTarget,type BlockedMember,type BlockScope} from "./chat-block-list";
import "./chat-block-list.css";

export type ChatBlocks={scope:BlockScope;items:BlockedMember[];error:string;canManage:boolean;isBlocked:(target:Pick<BlockTarget,"id"|"public_id">)=>boolean;allowsLiveMessage:(author:Pick<BlockTarget,"id"|"public_id">,owner:Pick<BlockTarget,"id"|"public_id">)=>boolean;setBlocked:(target:BlockTarget,blocked:boolean)=>boolean;canBlock:(target:Pick<BlockTarget,"id"|"public_id">)=>boolean};
const reasons={anonymous:"请先登录聊天室。",self:"不能屏蔽自己。",invalid:"该成员身份不可用。",limit:"屏蔽名单最多 200 位，请先解除一位茶友的屏蔽。"};
export function useChatBlocks(owner:BlockTarget|null|undefined):ChatBlocks{
 const scope=blockScope(owner),[state,setState]=useState<{scope:BlockScope;items:BlockedMember[]}>({scope:null,items:[]}),[failure,setFailure]=useState<{scope:BlockScope;message:string}>({scope:null,message:""});
 const currentOwner=useRef(owner);currentOwner.current=owner;
 // The previous account's rendered entries must not survive even a single account-switch render.
 const items=scope===state.scope?state.items:readBlocks(scope);
 useEffect(()=>{const sync=()=>{setState({scope,items:readBlocks(scope)});setFailure({scope,message:""})};sync();const storage=(e:StorageEvent)=>{if(e.key===blockStorageKey(scope)||e.key===null)sync()};const local=(e:Event)=>{if((e as CustomEvent).detail?.scope===scope)sync()};window.addEventListener("storage",storage);window.addEventListener(CHAT_BLOCK_EVENT,local);return()=>{window.removeEventListener("storage",storage);window.removeEventListener(CHAT_BLOCK_EVENT,local)}},[scope]);
 const setBlocked=useCallback((target:BlockTarget,blocked:boolean)=>{
  const current=currentOwner.current;if(!scope||blockScope(current)!==scope)return false;
  const next=changeBlock(readBlocks(scope),current,target,blocked);if(!next.ok){setFailure({scope,message:reasons[next.reason]});return false;}
  if(!writeBlocks(scope,next.items)){setFailure({scope,message:"浏览器无法保存屏蔽设置。请检查是否允许本地存储后重试。"});return false;}
  setState({scope,items:next.items});setFailure({scope,message:""});window.dispatchEvent(new CustomEvent(CHAT_BLOCK_EVENT,{detail:{scope}}));return true;
 },[scope]);
 const allowsLiveMessage=useCallback((author:Pick<BlockTarget,"id"|"public_id">,expectedOwner:Pick<BlockTarget,"id"|"public_id">)=>{
  const active=blockScope(currentOwner.current);return !!active&&active===blockScope(expectedOwner)&&!isBlockedIdentity(readBlocks(active),author);
 },[]);
 return {scope,items,error:failure.scope===scope?failure.message:"",canManage:!!scope,isBlocked:target=>isBlockedIdentity(items,target),allowsLiveMessage,setBlocked,canBlock:target=>!!scope&&!!owner&&target.id!==owner.id&&blockScope(target)!==null&&blockScope(target)!==scope};
}
const shield=<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m6 6 12 12"/></svg>;
export function ChatBlockMemberButton({blocks,target,className=""}:{blocks:ChatBlocks;target:BlockTarget;className?:string}){
 if(!blocks.canBlock(target))return null;
 const blocked=blocks.isBlocked(target);
 return <div className="ec-block-control"><button type="button" className={"ec-outline ec-block-member-button "+className} aria-pressed={blocked} onClick={()=>blocks.setBlocked(target,!blocked)} title="仅此设备：隐藏主聊天流并停止实时提醒，不通知对方。">{shield}{blocked?"解除屏蔽":"屏蔽茶友"}</button>{blocks.error&&<p className="ec-block-error" role="alert">{blocks.error}</p>}</div>;
}
export function ChatBlockedList({blocks}:{blocks:ChatBlocks}){
 if(!blocks.canManage)return null;
 return <section className="ec-block-list" aria-label="屏蔽的茶友"><header><h3>{shield}屏蔽的茶友</h3><span>{blocks.items.length}/{MAX_CHAT_BLOCKS}</span></header><p>仅此设备生效。收起被屏蔽茶友在主聊天流的消息，停止实时提示音、页面通知和新消息角标。不删除消息，也不会通知对方；搜索、置顶、讨论串等其他记录仍可查看。</p>
 {blocks.error&&<p className="ec-block-error" role="alert">{blocks.error}</p>}
 {blocks.items.length?<ul>{blocks.items.map(person=><li key={person.public_id||person.id}><span>{person.nickname}</span><button type="button" className="ec-outline" onClick={()=>blocks.setBlocked(person,false)} aria-label={`解除屏蔽 ${person.nickname}`}>解除屏蔽</button></li>)}</ul>:<div className="ec-block-empty">还没有屏蔽的茶友，可从成员资料中添加。</div>}
 </section>;
}
export function MutedMessagePlaceholder({messageId,authorNickname,scope,children}:{messageId:number;authorNickname:string;scope:BlockScope;children:React.ReactNode}){
 const [reveal,setReveal]=useState<{scope:BlockScope;messageId:number}|null>(null),expanded=reveal?.scope===scope&&reveal.messageId===messageId;
 return <div className="ec-blocked-message" data-message-id={expanded?undefined:messageId} tabIndex={expanded?undefined:-1} data-blocked-expanded={expanded?"true":"false"}>
 <div className="ec-blocked-summary">{shield}<span><strong>{authorNickname}</strong> 的消息已屏蔽</span><button type="button" className="ec-outline" aria-expanded={expanded} onClick={()=>setReveal(expanded?null:{scope,messageId})}>{expanded?"再次收起":"查看本条"}</button></div>
 {expanded&&children}
 </div>;
}
export function ChatMutedMessageBoundary({blocked,messageId,authorNickname,scope,children}:{blocked:boolean;messageId:number;authorNickname:string;scope:BlockScope;children:React.ReactNode}){
 return blocked?<MutedMessagePlaceholder messageId={messageId} authorNickname={authorNickname} scope={scope}>{children}</MutedMessagePlaceholder>:<>{children}</>;
}