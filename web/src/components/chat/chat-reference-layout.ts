import {useEffect,useRef,useState} from "react";
import type React from "react";
const KEY="eysnter-chat-panel-widths-v1";
type Side="left"|"right";
type Widths={left:number|null;right:number|null};
const min={left:240,right:260},max={left:520,right:600};
const defaults=(width:number)=>({left:width<=1200?280:335,right:width<=1200?340:380});
export function clampChatPanels(width:number,requested:Widths){
 const d=defaults(width),split=width<=1030&&width>=768,mobile=width<768;
 const requestedLeft=requested.left??d.left,requestedRight=requested.right??d.right;
 const right=Math.round(Math.max(min.right,Math.min(max.right,requestedRight,width-(split?0:min.left)-360)));
 const left=Math.round(Math.max(min.left,Math.min(max.left,requestedLeft,width-right-360)));
 return {left:mobile?d.left:left,right:mobile?d.right:right,split,mobile};
}
function saved():Widths{try{const data=JSON.parse(localStorage.getItem(KEY)||"null");return {left:Number.isFinite(data?.left)?Math.max(min.left,Math.min(max.left,data.left)):null,right:Number.isFinite(data?.right)?Math.max(min.right,Math.min(max.right,data.right)):null}}catch{return {left:null,right:null}}}
export function useReferenceLayout(){
 const [screen,setScreen]=useState(1440),[requested,setRequested]=useState<Widths>({left:null,right:null}),[ready,setReady]=useState(false),[dragging,setDragging]=useState<Side|null>(null);
 const stage=useRef<HTMLDivElement>(null),drag=useRef<{side:Side;start:number;width:number;pointer:number}|null>(null),frame=useRef<number>(0);
 useEffect(()=>{setRequested(saved());setReady(true);const el=stage.current;if(!el)return;const sync=()=>setScreen(el.clientWidth||window.innerWidth);sync();const ro=new ResizeObserver(sync);ro.observe(el);return()=>{ro.disconnect();cancelAnimationFrame(frame.current)}},[]);
 useEffect(()=>{if(ready&&!dragging)try{localStorage.setItem(KEY,JSON.stringify(requested))}catch{}},[requested,ready,dragging]);
 const sizes=clampChatPanels(screen,requested);
 const resize=(side:Side,width:number)=>setRequested(prev=>{const d=defaults(screen),other=side==="left"?sizes.right:sizes.split?0:sizes.left;const value=Math.max(min[side],Math.min(max[side],screen-other-360,width));return {...prev,[side]:Math.abs(value-d[side])<=10?d[side]:Math.round(value)}});
 const handle=(side:Side)=>({
  role:"separator",tabIndex:0,"aria-orientation":"vertical" as const,"aria-label":side==="left"?"调整房间侧栏宽度":"调整电台侧栏宽度","aria-valuemin":min[side],"aria-valuemax":max[side],"aria-valuenow":sizes[side],"data-dragging":dragging===side,
  onPointerDown:(e:React.PointerEvent<HTMLDivElement>)=>{if(e.button!==0)return;e.preventDefault();e.currentTarget.setPointerCapture(e.pointerId);drag.current={side,start:e.clientX,width:sizes[side],pointer:e.pointerId};setDragging(side)},
  onPointerMove:(e:React.PointerEvent<HTMLDivElement>)=>{const d=drag.current;if(!d||d.pointer!==e.pointerId)return;cancelAnimationFrame(frame.current);const next=d.width+(e.clientX-d.start)*(side==="left"?1:-1);frame.current=requestAnimationFrame(()=>resize(side,next))},
  onPointerUp:(e:React.PointerEvent<HTMLDivElement>)=>{if(drag.current?.pointer!==e.pointerId)return;cancelAnimationFrame(frame.current);const d=drag.current;resize(side,d.width+(e.clientX-d.start)*(side==="left"?1:-1));drag.current=null;setDragging(null)},
  onPointerCancel:()=>{drag.current=null;cancelAnimationFrame(frame.current);setDragging(null)},onLostPointerCapture:()=>{drag.current=null;setDragging(null)},
  onDoubleClick:()=>setRequested(prev=>({...prev,[side]:null})),
  onKeyDown:(e:React.KeyboardEvent<HTMLDivElement>)=>{if(e.key==="Home"){e.preventDefault();setRequested(prev=>({...prev,[side]:null}));return}if(e.key!=="ArrowLeft"&&e.key!=="ArrowRight")return;e.preventDefault();resize(side,sizes[side]+(e.key==="ArrowRight"?1:-1)*(side==="left"?16:-16))}
 });
 return {stage,sizes,dragging,handle,css:{"--ec-left-width":sizes.left+"px","--ec-right-width":sizes.right+"px"} as React.CSSProperties}
}
/* Swipe only starts at an edge, or within an already-open drawer; vertical scrolling and native editors win. */
export function useChatDrawerSwipe({mobile,leftOpen,rightOpen,onLeft,onRight}:{mobile:boolean;leftOpen:boolean;rightOpen:boolean;onLeft:(open:boolean)=>void;onRight:(open:boolean)=>void}){
 const start=useRef<{x:number;y:number;direction:"left"|"right";opening:boolean}|null>(null);
 const touchStart=(e:React.TouchEvent)=>{start.current=null;if(!mobile||e.touches.length!==1||document.querySelector("dialog[open]"))return;const p=e.touches[0],target=e.target as HTMLElement;if(target.closest("textarea,input,select,button,a,audio,video"))return;let direction:"left"|"right"|null=null,opening=false;
 if(leftOpen&&target.closest(".ec-room-panel"))direction="left";else if(rightOpen&&target.closest(".ec-inspector"))direction="right";else if(!leftOpen&&!rightOpen&&p.clientX<=22){direction="left";opening=true}else if(!leftOpen&&!rightOpen&&p.clientX>=window.innerWidth-22){direction="right";opening=true}if(direction)start.current={x:p.clientX,y:p.clientY,direction,opening}};
 const finishSwipe=(p:{clientX:number;clientY:number})=>{const s=start.current;if(!s)return;const dx=p.clientX-s.x,dy=p.clientY-s.y;if(Math.abs(dy)>25&&Math.abs(dy)>Math.abs(dx)*1.5){start.current=null;return}if(Math.abs(dx)<55||Math.abs(dx)<Math.abs(dy)*1.5)return;start.current=null;if(s.direction==="left"&&(s.opening?dx>0:dx<0))onLeft(s.opening);if(s.direction==="right"&&(s.opening?dx<0:dx>0))onRight(s.opening)};
 const touchMove=(e:React.TouchEvent)=>{if(e.touches.length===1)finishSwipe(e.touches[0]);else start.current=null};
 const touchEnd=(e:React.TouchEvent)=>{if(e.changedTouches.length)finishSwipe(e.changedTouches[0]);start.current=null};
 return {onTouchStart:touchStart,onTouchMove:touchMove,onTouchEnd:touchEnd,onTouchCancel:()=>{start.current=null}}
}

