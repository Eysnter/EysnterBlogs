import {useEffect,useMemo,useRef,useState,useCallback} from "react";
import type React from "react";
const THRESHOLD=160,OVERSCAN=1000,ESTIMATE=84;
export function virtualChatRange(heights:number[],top:number,height:number,overscan=OVERSCAN){
 const prefix=[0];for(const value of heights)prefix.push(prefix[prefix.length-1]+Math.max(1,value));
 let start=0,end=heights.length;const min=Math.max(0,top-overscan),max=top+height+overscan;
 while(start<heights.length&&prefix[start+1]<min)start++;
 end=start;while(end<heights.length&&prefix[end]<max)end++;
 end=Math.min(heights.length,Math.max(start+1,end));
 return {start,end,top:prefix[start],bottom:prefix[heights.length]-prefix[end],prefix}
}
export function useVirtualChat<T extends {id:number}>(items:T[],timeline:React.RefObject<HTMLDivElement|null>,atBottom:React.RefObject<boolean>){
 const list=useRef<HTMLDivElement>(null),sizes=useRef(new Map<number,number>()),elements=useRef(new Map<number,HTMLElement>()),observer=useRef<ResizeObserver|null>(null),[revision,setRevision]=useState(0),[viewport,setViewport]=useState({top:0,height:700}),raf=useRef(0),itemRef=useRef(items);
 itemRef.current=items;const virtual=items.length>THRESHOLD;
 const heights=useMemo(()=>items.map(x=>sizes.current.get(x.id)||ESTIMATE),[items,revision]);
 const range=useMemo(()=>virtual?virtualChatRange(heights,viewport.top,viewport.height):{start:0,end:items.length,top:0,bottom:0,prefix:[0]},[heights,virtual,viewport]);
 const rangeRef=useRef(range);rangeRef.current=range;
 const viewportSync=useCallback(()=>{const el=timeline.current,layer=list.current;if(!el||!layer)return;const offset=layer.getBoundingClientRect().top-el.getBoundingClientRect().top+el.scrollTop;const top=Math.max(0,el.scrollTop-offset),height=el.clientHeight;setViewport(v=>Math.abs(v.top-top)<1&&v.height===height?v:{top,height})},[timeline]);
 useEffect(()=>{const el=timeline.current;if(!el)return;const sync=()=>{cancelAnimationFrame(raf.current);raf.current=requestAnimationFrame(viewportSync)};el.addEventListener("scroll",sync,{passive:true});const ro=new ResizeObserver(sync);ro.observe(el);sync();return()=>{el.removeEventListener("scroll",sync);ro.disconnect();cancelAnimationFrame(raf.current)}},[timeline,viewportSync]);
 useEffect(()=>{if(!virtual)return;let scheduled=0,totalDelta=0;const ro=new ResizeObserver(entries=>{let changed=false;const el=timeline.current,layer=list.current,ids=itemRef.current;const visibleTop=el&&layer?Math.max(0,el.getBoundingClientRect().top-layer.getBoundingClientRect().top):0;
 for(const entry of entries){const id=Number((entry.target as HTMLElement).dataset.virtualMessage),h=Math.ceil(entry.target.getBoundingClientRect().height),old=sizes.current.get(id)||ESTIMATE;if(!Number.isSafeInteger(id)||h<=0||Math.abs(h-old)<1)continue;
 const index=ids.findIndex(x=>x.id===id),top=rangeRef.current.prefix[index]||0;if(index>=0&&top+old<visibleTop)totalDelta+=h-old;sizes.current.set(id,h);changed=true}
 if(changed){cancelAnimationFrame(scheduled);scheduled=requestAnimationFrame(()=>{setRevision(v=>v+1);const current=timeline.current;if(current){if(atBottom.current)requestAnimationFrame(()=>current.scrollTop=current.scrollHeight);else if(totalDelta)current.scrollTop+=totalDelta}totalDelta=0;viewportSync()})}
 });observer.current=ro;for(const el of elements.current.values())ro.observe(el);return()=>{observer.current=null;ro.disconnect();cancelAnimationFrame(scheduled)}},[virtual,timeline,atBottom,viewportSync]);
 const register=(id:number)=>(node:HTMLDivElement|null)=>{const old=elements.current.get(id);if(old&&old!==node){observer.current?.unobserve(old);elements.current.delete(id)}if(node){elements.current.set(id,node);observer.current?.observe(node)}};
 const jump=useCallback((id:number)=>{const el=timeline.current,layer=list.current;if(!el||!layer)return;const index=itemRef.current.findIndex(x=>x.id===id);if(index<0)return;if(itemRef.current.length>THRESHOLD){const offset=layer.getBoundingClientRect().top-el.getBoundingClientRect().top+el.scrollTop;atBottom.current=false;el.scrollTop=offset+(rangeRef.current.prefix[index]||0)-el.clientHeight/3;viewportSync()}requestAnimationFrame(()=>requestAnimationFrame(()=>el.querySelector('[data-message-id="'+id+'"]')?.scrollIntoView({block:"center"})))},[timeline,viewportSync,atBottom]);
 return {virtual,list,register,start:range.start,end:Math.min(items.length,range.end),top:range.top,bottom:range.bottom,jump}
}

