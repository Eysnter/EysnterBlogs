import React,{useEffect,useRef,useState} from "react";
import {Modal,Icon} from "./chat-ui";
import {useAttachmentResource} from "./chat-attachment-resource";
import {isImageMime,type ChatMediaItem} from "./chat-media";
import "./chat-media.css";
type Props={scope:"room"|"message";items:ChatMediaItem[];selectedKey:string|null;token?:string;onSelect:(key:string)=>void;onClose:()=>void;more?:boolean;loadingOlder?:boolean;onLoadOlder?:()=>void};
function Thumb({item,index,selected,token,onSelect}:{item:ChatMediaItem;index:number;selected:boolean;token?:string;onSelect:()=>void}){
 const {src,mime}=useAttachmentResource(item.attachment,token);
 return <button type="button" aria-label={"查看第 "+(index+1)+" 张图片"} aria-pressed={selected} onClick={onSelect} title={item.attachment.name}>{src&&mime&&isImageMime(mime)?<img src={src} alt="" loading="lazy"/>:<span>{index+1}</span>}</button>
}
export function ChatMediaViewer({scope,items,selectedKey,token,onSelect,onClose,more,loadingOlder,onLoadOlder}:Props){
 const current=items.findIndex(i=>i.key===selectedKey),index=current<0?0:current,item=items[index],resource=useAttachmentResource(item?.attachment,token),ready=resource.status==="ready"&&!!resource.mime&&isImageMime(resource.mime),[zoom,setZoom]=useState(1),swipe=useRef<{x:number;y:number}|null>(null),viewRef=useRef<HTMLElement>(null);
 const move=(delta:number)=>{const next=items[index+delta];if(next)onSelect(next.key)};
 const magnify=(delta:number)=>setZoom(z=>Math.max(1,Math.min(3,z+delta)));
 useEffect(()=>setZoom(1),[selectedKey]);
 useEffect(()=>{const onKey=(e:KeyboardEvent)=>{const dialogs=document.querySelectorAll("dialog[open]"),dialog=viewRef.current?.closest("dialog");if(!dialog||dialogs[dialogs.length-1]!==dialog)return;if(e.key==="ArrowLeft"){e.preventDefault();move(-1)}else if(e.key==="ArrowRight"){e.preventDefault();move(1)}else if(e.key==="+"||e.key==="="){e.preventDefault();magnify(.5)}else if(e.key==="-"){e.preventDefault();magnify(-.5)}else if(e.key==="0"){e.preventDefault();setZoom(1)}};document.addEventListener("keydown",onKey);return()=>document.removeEventListener("keydown",onKey)},[index,items,onSelect]);
 const start=Math.max(0,Math.min(index-4,items.length-9)),end=Math.min(items.length,start+9);
 return <Modal title={scope==="room"?"图片画廊":"聊天图片"} subtitle={scope==="room"?"仅展示当前房间已加载消息中的图片":"当前消息内的图片"} onClose={onClose} className="ec-media-dialog">
  <section className="ec-media-view" ref={viewRef} data-chat-media-key={item?.key} tabIndex={0}>
   {item?<><div className="ec-media-bar"><div><b aria-live="polite">{index+1} / {items.length}</b><small>{item.attachment.name||"图片"}</small></div><div className="ec-media-controls"><button type="button" className="ec-outline" aria-label="缩小" disabled={zoom<=1||!ready} onClick={()=>magnify(-.5)}>−</button><button type="button" className="ec-outline" aria-label="恢复原始缩放" onClick={()=>setZoom(1)} disabled={!ready}>{Math.round(zoom*100)}%</button><button type="button" className="ec-outline" aria-label="放大" disabled={zoom>=3||!ready} onClick={()=>magnify(.5)}>＋</button></div></div>
    <div className={"ec-media-stage"+(zoom>1?" is-zoomed":"")} onPointerDown={e=>{if(e.pointerType==="touch"&&zoom===1)swipe.current={x:e.clientX,y:e.clientY}}} onPointerCancel={()=>{swipe.current=null}} onPointerUp={e=>{const p=swipe.current;swipe.current=null;if(p&&Math.abs(e.clientX-p.x)>45&&Math.abs(e.clientY-p.y)<Math.abs(e.clientX-p.x)*.65)move(e.clientX<p.x?1:-1)}}>
     <div className="ec-media-viewport">{ready?<img src={resource.src} alt={item.attachment.name||"聊天原图"} draggable={false} style={{width:zoom===1?undefined:zoom*100+"%",maxWidth:zoom===1?"100%":"none",maxHeight:zoom===1?"100%":"none"}}/>:<p role="status">{resource.status==="loading"?"正在加载图片…":"图片已撤回、权限不足或暂不可用。"}</p>}</div>
     <button type="button" className="ec-media-prev" aria-label="上一张" disabled={index===0} onClick={()=>move(-1)}>‹</button><button type="button" className="ec-media-next" aria-label="下一张" disabled={index>=items.length-1} onClick={()=>move(1)}>›</button>
    </div>
    {items.length>1&&<div className="ec-media-thumbs" aria-label="图片缩略图">{items.slice(start,end).map((it,offset)=><Thumb key={it.key} item={it} index={start+offset} selected={it.key===item.key} token={token} onSelect={()=>onSelect(it.key)}/>)}</div>}
    <footer className="ec-media-footer"><span>{item.author}</span>{ready&&resource.src&&<a className="ec-outline" href={resource.src} download={resource.filename}><Icon name="download" size={16}/> 下载图片</a>}</footer>
   </>:<p role="status">已加载消息中没有图片。</p>}
   {scope==="room"&&more&&<button type="button" className="ec-outline ec-media-load" disabled={loadingOlder} onClick={onLoadOlder}>{loadingOlder?"正在加载更早消息…":"加载更早消息中的图片"}</button>}
  </section>
 </Modal>
}
