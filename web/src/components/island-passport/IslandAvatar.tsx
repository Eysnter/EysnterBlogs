import React,{useId,useState} from "react";
import {ANIMAL_AVATARS,animalAvatarURL,resolveIslandAvatar,type IslandAvatarIdentity,type AnimalAvatarId} from "./island-avatar";
import "./island-avatar.css";
export type IslandAvatarProps={identity?:IslandAvatarIdentity;size?:number;alt?:string;className?:string;loading?:"eager"|"lazy"};
export function IslandAvatar({identity={},size=40,alt="",className="",loading="lazy"}:IslandAvatarProps){
 const resolved=resolveIslandAvatar(identity),[failed,setFailed]=useState<string|null>(null),avatar=resolveIslandAvatar(identity,failed===resolved.src),[localFailed,setLocalFailed]=useState<string|null>(null);
 return <span className={"island-avatar "+className} style={{width:size,height:size}} data-animal={avatar.animal} data-avatar-kind={avatar.kind}>
 {localFailed===avatar.src?<span className="island-avatar-fallback" role={alt?"img":undefined} aria-label={alt||undefined}><svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="15" r="7" fill="currentColor"/><path d="M8 31a12 12 0 0 1 24 0" fill="currentColor"/></svg></span>:<img src={avatar.src} alt={alt} width={size} height={size} loading={loading} decoding="async" referrerPolicy="no-referrer" onError={()=>{if(avatar.kind==="image")setFailed(avatar.src);else setLocalFailed(avatar.src)}}/>}
 </span>
}
export type AnimalAvatarPickerProps={value?:AnimalAvatarId|null;onChange:(id:AnimalAvatarId)=>void;disabled?:boolean;label?:string};
export function AnimalAvatarPicker({value,onChange,disabled=false,label="选择你的岛民头像"}:AnimalAvatarPickerProps){
 const groupId=useId(); return <fieldset className="island-avatar-picker" disabled={disabled}><legend>{label}</legend><p className="island-avatar-picker-hint">挑一位小岛伙伴。可随时在个人资料中更换。</p><div className="island-avatar-grid">
 {ANIMAL_AVATARS.map((animal,i)=><label key={animal.id} className={"island-avatar-option"+(value===animal.id?" is-selected":"")} style={{"--avatar-tone":animal.tone} as React.CSSProperties}>
 <input type="radio" name={"island-animal-avatar-"+groupId} value={animal.id} checked={value===animal.id} onChange={()=>onChange(animal.id)} aria-label={animal.label}/><span className="island-avatar-number" aria-hidden="true">{String(i+1).padStart(2,"0")}</span>
 <img src={animalAvatarURL(animal.id)} alt="" width={70} height={70} decoding="async" loading="lazy"/><span className="island-avatar-label">{animal.label}</span><span className="island-avatar-check" aria-hidden="true"><svg viewBox="0 0 16 16"><path d="m3 8 3 3 7-7" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2"/></svg></span>
 </label>)}
 </div><span className="island-avatar-sr" role="status">{value?ANIMAL_AVATARS.find(x=>x.id===value)?.label+"已选择":""}</span></fieldset>
}
export default IslandAvatar;
