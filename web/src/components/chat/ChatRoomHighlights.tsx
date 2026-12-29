import React,{useEffect,useState} from "react";
import type {ChatApi,ChatHistory,ChatMessage} from "./chat-api";
import {Icon,Modal,labelOf} from "./chat-ui";
import {pinnedPreview,unreadBadge} from "./chat-room-highlights";
import "./chat-room-highlights.css";
export function ChatPinnedStrip({api,roomId,token,cached,revision,onOpen}:{api:ChatApi;roomId:number;token?:string;cached:ChatMessage[];revision:number;onOpen:()=>void}){
 const scope=`${roomId}:${token||""}`;
 const [result,setResult]=useState<{scope:string;data:ChatHistory}|null>(null);
 useEffect(()=>{if(!roomId)return;const abort=new AbortController();setResult(null);void api.lists(roomId,"pinned",token,undefined,abort.signal).then(data=>{if(!abort.signal.aborted&&Array.isArray(data.items))setResult({scope,data})}).catch(()=>{});return()=>abort.abort()},[api,scope,revision]);
 const pin=pinnedPreview(roomId,cached,result?.scope===scope?result.data:null);
 if(!pin)return null;
 return <button type="button" className="ec-pinned ec-room-highlight" onClick={onOpen} aria-label="查看置顶消息"><span className="ec-highlight-mark"><Icon name="pin" size={16}/></span><span className="ec-highlight-copy"><b>置顶消息</b><span>{pin.message.author.nickname}：{labelOf(pin.message)}</span></span>{pin.count&&<span className="ec-highlight-count">{pin.count}</span>}<Icon name="arrow" size={14}/></button>;
}
export function ChatAnnouncementModal({title,text,onClose}:{title:string;text:string;onClose:()=>void}){return <Modal title="房间公告" subtitle={title} className="ec-announcement-dialog" onClose={onClose}><div className="ec-announce-paper"><div className="ec-announce-stamp" aria-hidden="true"><Icon name="pin" size={24}/></div><p>{text}</p></div><button type="button" className="ec-outline ec-full" onClick={onClose}>返回茶室</button></Modal>}
export function ChatUnreadNotice({roomId,unread,onLatest}:{roomId:number;unread:number;onLatest:()=>void}){const [dismissed,setDismissed]=useState<{room:number;count:number}>({room:roomId,count:0});useEffect(()=>{if(unread===0||roomId!==dismissed.room)setDismissed({room:roomId,count:0})},[unread,roomId,dismissed.room]);const badge=unreadBadge(unread,dismissed.room===roomId?dismissed.count:0);if(!badge)return null;return <div className="ec-unread-toast" aria-label="未读消息提示"><button type="button" onClick={onLatest}>{badge}<Icon name="arrow" size={15}/></button><button type="button" aria-label="隐藏未读提示" title="隐藏提示，未读状态保持" onClick={()=>setDismissed({room:roomId,count:unread})}><Icon name="close" size={15}/></button></div>}