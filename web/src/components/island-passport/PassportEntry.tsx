import React,{useEffect,useRef,useState} from "react";
import {IslandAvatar} from "./IslandAvatar";
import {usePassport,type PassportProfile} from "./passport-session";
import "./island-passport.css";
type GlyphName="card"|"person"|"chat"|"shield"|"arrow"|"leaf"|"mail"|"logout"|"note"|"link";
export function Glyph({name,size=20}:{name:GlyphName;size?:number}){const paths:Record<GlyphName,React.ReactNode>={
 card:<><rect x="3" y="5.5" width="18" height="13" rx="2.5"/><circle cx="8.5" cy="10.7" r="1.65"/><path d="M5.8 15.5c.5-2.4 4.9-2.4 5.4 0M13 10h5M13 14h4"/></>,
 person:<><circle cx="12" cy="8" r="3.2"/><path d="M5.5 20v-2a6.5 6.5 0 0 1 13 0v2"/></>,
 chat:<><path d="M4 5.5h16v10.8H10l-4.6 3.5.6-3.5H4z"/><path d="M8 10.7h.1m3.9 0h.1m3.9 0h.1"/></>,
 shield:<><path d="M12 3 4.5 6v5.4c0 4.5 2.7 7.7 7.5 9.6 4.8-1.9 7.5-5.1 7.5-9.6V6z"/><path d="m9 12 2 2 4-4"/></>,
 arrow:<path d="M5 12h14m-6-6 6 6-6 6"/>,leaf:<><path d="M5 19c2-4 5.6-7 10-10M7.5 15c-3-7 7-13 13-10-1 8-5 12-13 10z"/></>,
 mail:<><rect x="3" y="5.5" width="18" height="13" rx="2"/><path d="m4 7 8 6 8-6"/></>,
 logout:<><path d="M12 4H5v16h7m-1-8h10m-4-4 4 4-4 4"/></>,
 note:<><rect x="5" y="3.5" width="14" height="17" rx="2"/><path d="M9 8h6m-6 4h6m-6 4h4"/></>,
 link:<><path d="m10 14-1.5 1.5a3.5 3.5 0 1 1-5-5L7 7a3.5 3.5 0 0 1 5 0M14 10l1.5-1.5a3.5 3.5 0 0 1 5 5L17 17a3.5 3.5 0 0 1-5 0M8 12h8"/></>
};return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>}
export const kindLabel=(p:PassportProfile)=>p.kind==="verified_guest"?"邮箱认证游客":p.kind==="waline"?"Waline 正式岛民":"本站正式岛民";
export const imageIdentity=(p:PassportProfile)=>({...p.identity,avatar_animal:p.avatar_animal,avatar_source:p.avatar_source});
const links:{href:string;name:string;glyph:GlyphName}[]=[{href:"/passport/",name:"我的岛民证",glyph:"card"},{href:"/passport/#profile",name:"编辑公开资料",glyph:"person"},{href:"/passport/#interactions",name:"互动与消息",glyph:"chat"},{href:"/passport/#security",name:"安全与隐私",glyph:"shield"}];

export function PassportEntry({preview=false}:{preview?:boolean}){
 const {phase,profile}=usePassport(preview),[open,setOpen]=useState(false);const ref=useRef<HTMLDivElement>(null),button=useRef<HTMLButtonElement>(null);
 useEffect(()=>{if(!open)return;const esc=(e:KeyboardEvent)=>{if(e.key==="Escape"){setOpen(false);button.current?.focus()}};const outside=(e:PointerEvent)=>{if(!ref.current?.contains(e.target as Node))setOpen(false)};document.addEventListener("keydown",esc);document.addEventListener("pointerdown",outside);return()=>{document.removeEventListener("keydown",esc);document.removeEventListener("pointerdown",outside)}},[open]);
 if(preview)return <button type="button" disabled className="ij-icon-pill ij-passport-entry" aria-label="岛民通行证 · 预览" title="预览不进行登录"><Glyph name="card" size={17}/></button>;
 if(phase!=="ready"||!profile)return <a href="/passport/" data-no-swup="true" className="ij-icon-pill ij-passport-entry" aria-label="岛民通行证" title="岛民通行证：登录或领取"><Glyph name="card" size={19}/></a>;
 return <div ref={ref} className="ij-passport-anchor"><button ref={button} type="button" className="ij-icon-pill ij-passport-entry is-signed" aria-label={"岛民通行证 · "+profile.identity.nickname} aria-haspopup="true" aria-expanded={open} aria-controls={open?"ij-passport-links":undefined} title={profile.identity.nickname+" · "+kindLabel(profile)} onClick={()=>setOpen(v=>!v)}><IslandAvatar identity={imageIdentity(profile)} size={28}/></button>
 {open&&<div id="ij-passport-links" className="ij-passport-dropdown"><div className="ip-dropdown-identity"><IslandAvatar identity={imageIdentity(profile)} size={42}/><div><b>{profile.identity.nickname}</b><small>{kindLabel(profile)}</small></div></div><nav aria-label="岛民通行证功能">{links.map(item=><a key={item.href} href={item.href} data-no-swup="true" onClick={()=>setOpen(false)}><Glyph name={item.glyph} size={17}/>{item.name}<Glyph name="arrow" size={14}/></a>)}</nav><p>阅读文章无需登录。</p></div>}</div>
}
