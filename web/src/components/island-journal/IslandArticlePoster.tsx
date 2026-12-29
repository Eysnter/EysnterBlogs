import React,{useEffect,useRef,useState} from "react";
import {Button} from "animal-island-ui";
import {IslandIcon} from "./IslandIcon";
import type {SharePosterPalette} from "../../utils/share-poster";
import "./island-article-poster.css";
export interface IslandPosterProps {title:string;description:string;author:string;published:string;siteTitle:string;postPath:string;coverUrl?:string;avatarUrl?:string;includeCover:boolean;}
export function islandArticleShareURL(postPath:string){
 if(!/^\/posts\/article-[1-9]\d{0,9}\/$/.test(postPath))throw new Error("文章地址不可用");
 return new URL(postPath,location.origin).href;
}
function localImage(value?:string){
 if(!value)return undefined;
 try{const parsed=new URL(value,location.origin);return parsed.origin===location.origin&&/^https?:$/.test(parsed.protocol)&&!parsed.username&&!parsed.password&&!parsed.search&&!parsed.hash&&/^\/(?:images|assets|media\/assets|_astro|og|favicon)\//.test(parsed.pathname)?parsed.href:undefined}catch{return undefined}
}
function palette(element:HTMLElement):SharePosterPalette{
 const css=getComputedStyle(element),v=(name:string,fallback:string)=>css.getPropertyValue(name).trim()||fallback;
 return {surfaceContainerLowest:v("--ij-paper","#fffaf0"),surfaceContainerLow:v("--ij-paper-warm","#f8f0dd"),surfaceContainerHigh:v("--ij-paper-deep","#eadfc3"),onSurface:v("--ij-ink-strong","#3e372c"),onSurfaceVariant:v("--ij-ink-soft","#756a54"),primary:v("--ij-mint","#538b70"),primaryContainer:v("--ij-mint-soft","#dbead7"),onPrimaryContainer:v("--ij-ink-strong","#3e372c"),outlineVariant:v("--ij-border","#d2c9b4")};
}
export default function IslandArticlePoster(props:IslandPosterProps){
 const dialog=useRef<HTMLDialogElement>(null),abort=useRef<AbortController|null>(null),blob=useRef<string|null>(null),generation=useRef(0);
 const [state,setState]=useState<"idle"|"busy"|"ready"|"error">("idle"),[url,setUrl]=useState(""),[cover,setCover]=useState(props.includeCover),[link,setLink]=useState("");
 function clear(){generation.current++;abort.current?.abort();abort.current=null;if(blob.current){URL.revokeObjectURL(blob.current);blob.current=null}setUrl("");setState("idle")}
 async function generate(include:boolean){
  clear();const current=generation.current,controller=new AbortController();abort.current=controller;setState("busy");
  try{
   const articleUrl=islandArticleShareURL(props.postPath);setLink(articleUrl);
   const {generateSharePoster}=await import("../../utils/share-poster");
   if(controller.signal.aborted)return;
   const poster=await generateSharePoster({title:props.title,description:props.description,author:props.author,published:props.published,siteTitle:props.siteTitle,url:articleUrl,coverUrl:include?localImage(props.coverUrl):undefined,avatarUrl:localImage(props.avatarUrl),labels:{author:"作者",scanToRead:"扫码阅读原文"},palette:palette(document.documentElement),signal:controller.signal});
   if(controller.signal.aborted||generation.current!==current)return;
   blob.current=URL.createObjectURL(poster);setUrl(blob.current);setState("ready");
  }catch{if(!controller.signal.aborted&&generation.current===current)setState("error")}
 }
 useEffect(()=>()=>{generation.current++;abort.current?.abort();if(blob.current)URL.revokeObjectURL(blob.current)},[]);
 const open=()=>{if(!dialog.current?.open){dialog.current?.showModal();void generate(cover)}};
 const close=()=>dialog.current?.close();
 async function download(){if(!url)return;const {sanitizeFilename}=await import("../../utils/share-poster");const link=document.createElement("a");link.href=url;link.download=sanitizeFilename(props.title)+".png";link.click()}
 return <span><Button type="default" size="small" onClick={open} icon={<IslandIcon name="albums" size={15}/>}>分享海报</Button>
 <dialog ref={dialog} className="ij-poster-dialog" aria-label="文章分享海报" onClose={clear} onClick={e=>{if(e.target===dialog.current){const r=dialog.current.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)close()}}}>
 <header><div><strong><IslandIcon name="albums" size={18}/> 手账分享海报</strong><small>本机生成图片，无需上传给任何服务。</small></div><button type="button" className="ij-poster-close" onClick={close} aria-label="关闭分享海报">×</button></header>
 <div className="ij-poster-preview" aria-live="polite">{state==="busy"?<p>正在本地绘制海报…</p>:state==="error"?<p>无法生成海报，请重试。{<button type="button" onClick={()=>void generate(cover)}>重试</button>}</p>:url?<img src={url} alt="文章分享海报（含二维码）"/>:null}</div>
 <div className="ij-poster-footer">{props.coverUrl&&<label><input type="checkbox" checked={cover} onChange={e=>{setCover(e.target.checked);void generate(e.target.checked)}}/>包含封面（仅本站图片）</label>}{link&&<small className="ij-poster-url">二维码：{link}</small>}<Button type="primary" size="middle" disabled={state!=="ready"} onClick={()=>void download()}>保存 PNG 海报</Button></div>
 </dialog></span>
}

