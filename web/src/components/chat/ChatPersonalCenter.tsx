import React,{useEffect,useState} from "react";
import {Modal,Icon} from "./chat-ui";
import {ChatApi,type ChatSession,type ChatIdentity} from "./chat-api";
import ChatProfilePanel from "./ChatProfilePanel";
import ChatDeviceSettings from "./ChatDeviceSettings";
import ChatMatrixAccountPanel from "./ChatMatrixAccountPanel";
import {resolveWalineURL} from "./chat-waline-session";
import "./chat-personal.css";

export default function ChatPersonalCenter({api,apiBase,session,roomId,busy,onClose,onLogout,onIdentityChange,preferencesPanel,onUpgrade}:{api:ChatApi;apiBase:string;session:ChatSession;roomId:number;busy:boolean;onClose:()=>void;onLogout:()=>void;onIdentityChange:(v:ChatIdentity)=>void;preferencesPanel?:React.ReactNode;onUpgrade?:()=>void}){
 const [account,setAccount]=useState<string>(""),[walineProfile,setWalineProfile]=useState("");
 useEffect(()=>{
  const ac=new AbortController();setAccount("");setWalineProfile("");
  if(session.identity.role==="member"){
   api.accountMe(session.token,ac.signal).then(v=>{if(!ac.signal.aborted)setAccount(v.username||"")}).catch(()=>{});
   if(session.provider==="waline")api.walineConfig(ac.signal).then(c=>{if(!ac.signal.aborted&&c.enabled&&c.server_url){const base=resolveWalineURL(c.server_url,location.href);if(base)setWalineProfile(base.href.replace(/\/$/,"")+"/ui/profile?lng=zh-CN")}}).catch(()=>{});
  }
  return()=>ac.abort();
 },[api,session.token,session.provider,session.identity.role]);
 const role=session.identity.role==="guest"?(session.guest_verified?"已验证访客":"未验证临时访客"):session.provider==="waline"?"Waline 已认证":session.identity.role==="admin"||session.identity.role==="owner"?"站主授权":"本站注册账号";
 return <Modal title="个人中心" subtitle="管理公开资料、账号及此设备的聊天偏好。" className="ec-personal-dialog" onClose={onClose}><div className="ec-personal-grid">
  <div className="ec-personal-column ec-personal-identity">
   <section className="ec-personal-section ec-personal-public"><h3>公开资料</h3><ChatProfilePanel compact token={session.token} identity={session.identity} roomId={roomId} apiBase={apiBase} onIdentityChange={onIdentityChange}/></section>
   <section className="ec-personal-section"><h3>账号信息</h3><dl className="ec-personal-info"><div><dt>登录身份</dt><dd>{role}</dd></div>{account&&session.provider!=="waline"&&<div><dt>账号名称</dt><dd>{account}</dd></div>}</dl><div className="ec-personal-account-actions">{walineProfile&&<a className="ec-outline" href={walineProfile} target="_blank" rel="noopener noreferrer">Waline 个人中心 ↗</a>}{onUpgrade&&<button type="button" className="ec-outline" onClick={onUpgrade}>登录正式账号</button>}</div></section>
   <ChatMatrixAccountPanel token={session.token} apiBase={apiBase}/>
   <footer className="ec-personal-footer"><button type="button" className="ec-outline ec-personal-logout" disabled={busy} onClick={onLogout}>{session.provider==="waline"?"退出本站账号":"退出登录"}</button></footer>
  </div>
  <div className="ec-personal-column ec-personal-preferences"><section className="ec-personal-section"><h3>消息提醒</h3><ChatDeviceSettings compact identity={session.identity} currentRoom={roomId} token={session.token}/></section>{preferencesPanel&&<section className="ec-personal-section"><h3>聊天偏好</h3>{preferencesPanel}</section>}</div>
 </div></Modal>;
}


