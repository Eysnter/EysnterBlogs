import React,{useEffect,useRef,useState} from "react";
import {createPortal} from "react-dom";
import {IslandIcon} from "./IslandIcon";
import {contextMenuConfig} from "@/config/contextMenuConfig";
import {copyPageLink} from "@utils/copy-page-link";
import "./island-context-menu.css";

export function IslandContextMenu(){
 const [point,setPoint]=useState<{x:number;y:number}|null>(null);
 const [notice,setNotice]=useState("");
 const menu=useRef<HTMLDivElement>(null),previous=useRef<HTMLElement|null>(null);
 const close=()=>{setPoint(null);previous.current?.focus({preventScroll:true})};
 useEffect(()=>{
  if(!contextMenuConfig.enable)return;
  const show=(e:MouseEvent)=>{
   if(e.defaultPrevented||document.body.dataset.rightClickMode!=="custom"||!window.matchMedia("(min-width:1024px) and (hover:hover) and (pointer:fine)").matches)return;
   if(!(e.target instanceof Element)||e.target.closest("input,textarea,select,[contenteditable]:not([contenteditable='false']),[role='textbox'],a,button,img,video,audio,[role='menu'],[role='dialog']")||window.getSelection()?.toString().trim())return;
   if(contextMenuConfig.pages?.length){const page=document.querySelector("[data-current-page]")?.getAttribute("data-current-page");if(!contextMenuConfig.pages.some(p=>p===page))return}
   if(!contextMenuConfig.actions.some(a=>a==="sharePageLink"||(a==="backToTop"&&window.scrollY>0)))return;
   e.preventDefault();previous.current=document.activeElement as HTMLElement;
   setPoint({x:Math.max(8,Math.min(e.clientX,window.innerWidth-224)),y:Math.max(8,Math.min(e.clientY,window.innerHeight-114))});
  };
  const away=(e:MouseEvent)=>{if(menu.current&&!menu.current.contains(e.target as Node))setPoint(null)};
  const dismiss=()=>setPoint(null);
  document.addEventListener("contextmenu",show);document.addEventListener("mousedown",away);
  document.addEventListener("astro:page-load",dismiss);window.addEventListener("resize",dismiss);window.addEventListener("scroll",dismiss,{passive:true});
  return()=>{document.removeEventListener("contextmenu",show);document.removeEventListener("mousedown",away);document.removeEventListener("astro:page-load",dismiss);window.removeEventListener("resize",dismiss);window.removeEventListener("scroll",dismiss)};
 },[]);
 useEffect(()=>{if(point)menu.current?.querySelector("button")?.focus({preventScroll:true})},[point]);
 if(!point)return notice?createPortal(<span role="status" className="ij-context-notice">{notice}</span>,document.body):null;
 return createPortal(<div ref={menu} role="menu" aria-label="海岛快捷菜单" className="ij-context-menu" style={{left:point.x,top:point.y}} onKeyDown={e=>{
  if(e.key==="Escape"||e.key==="Tab"){e.stopPropagation();close();return}
  if(e.key==="ArrowDown"||e.key==="ArrowUp"||e.key==="Home"||e.key==="End"){e.preventDefault();const buttons=[...menu.current!.querySelectorAll("button")];const i=buttons.indexOf(document.activeElement as HTMLButtonElement);buttons[e.key==="Home"?0:e.key==="End"?buttons.length-1:(i+(e.key==="ArrowDown"?1:-1)+buttons.length)%buttons.length]?.focus()}
 }}>
 {contextMenuConfig.actions.includes("sharePageLink")&&<button type="button" role="menuitem" onClick={async()=>{close();try{setNotice(await copyPageLink()?"页面链接已复制":"未能复制链接")}catch{setNotice("未能复制链接")}window.setTimeout(()=>setNotice(""),2200)}}><IslandIcon name="link" size={17}/>复制本页链接</button>}
 {contextMenuConfig.actions.includes("backToTop")&&window.scrollY>0&&<button type="button" role="menuitem" onClick={()=>{close();window.scrollTo({top:0,behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth"})}}><span style={{transform:"rotate(180deg)"}}><IslandIcon name="chevron-down" size={17}/></span>返回顶部</button>}
 </div>,document.body)
}
