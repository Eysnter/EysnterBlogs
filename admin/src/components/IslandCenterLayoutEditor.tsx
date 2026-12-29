import {useState,type DragEvent} from "react";
import {ArrowUp,ArrowDown,ArrowLeft,ArrowRight,GripVertical,X,LayoutGrid,RotateCcw} from "lucide-react";
import {widgetType,islandCenterCatalog,isIslandCenterPortable,resolveIslandCenterItems,moveIslandCenterItem,removeIslandCenterItem,resetIslandCenterLayout} from "../utils/islandCenterLayout";
import type {PageWidgetLayout,PageWidgetScope} from "../utils/pageWidgetsCatalog";
type SectionPref={id:string;visible:boolean};
export default function IslandCenterLayoutEditor({layout,scope,sections,defaultLayout,onLayout,onDragStart,onDragEnd,dragged}:{layout:PageWidgetLayout;defaultLayout?:PageWidgetLayout;scope:PageWidgetScope;sections?:readonly SectionPref[];onLayout:(layout:PageWidgetLayout)=>void;onDragStart:(e:DragEvent,id:string)=>void;onDragEnd:()=>void;dragged:string|null}){
 const order=resolveIslandCenterItems(layout,scope,sections),catalog=islandCenterCatalog(scope);
 const update=(id:string,dest:"left"|"center"|"right",index:number)=>onLayout(moveIslandCenterItem(layout,scope,id,dest,index,sections));
 const [target,setTarget]=useState<number|null>(null);
 const eligible=Boolean(dragged&&catalog.some(x=>x.id===widgetType(dragged)));
 const accept=(e:DragEvent,index:number)=>{if(!eligible)return;e.preventDefault();e.stopPropagation();const id=dragged||e.dataTransfer.getData("application/x-blog-center-module")||e.dataTransfer.getData("application/x-blog-widget");if(catalog.some(x=>x.id===widgetType(id)))update(id,"center",index);setTarget(null);onDragEnd();};
 const over=(e:DragEvent,index:number)=>{if(!eligible)return;e.preventDefault();e.stopPropagation();setTarget(index)};
 return <section className={"pwm-column"+(target!==null&&eligible?" is-drop-col":"")} aria-label="中央区域编排" onDragOver={e=>over(e,order.length)} onDrop={e=>accept(e,order.length)} onDragLeave={e=>{if(!(e.relatedTarget instanceof Node)||!e.currentTarget.contains(e.relatedTarget))setTarget(null)}}>
  <div className="pwm-col-head"><strong>中央栏</strong><span className="pwm-col-badge">{order.length} 个</span></div>
  <div className="pwm-col-list">
    {!order.length&&<div className="pwm-col-empty">暂无中央组件 · 在组件库中添加</div>}
    {order.map((item,index)=>{
     const meta=catalog.find(x=>x.id===widgetType(item.id))!;
     return <div key={item.id} className={"pwm-card pwm-card-compact"+(dragged===item.id?" is-dragging":"")+(target===index&&eligible?" drop-before":"")} data-center-layout-item={item.id} draggable onDragStart={e=>onDragStart(e,item.id)} onDragEnd={()=>{setTarget(null);onDragEnd()}} onDragOver={e=>{const rect=e.currentTarget.getBoundingClientRect();over(e,index+(e.clientY>rect.top+rect.height/2?1:0));}} onDrop={e=>{const rect=e.currentTarget.getBoundingClientRect();accept(e,index+(e.clientY>rect.top+rect.height/2?1:0));}}>
      <div className="pwm-compact-left"><span className="pwm-grip" title="按住拖拽排序"><GripVertical size={14}/></span><span className="pwm-icon-box is-ded" data-widget-origin={meta.portable?"dashboard":meta.scopes[0]}><LayoutGrid size={14}/></span><strong className="pwm-compact-name">{item.customTitle||meta.name}{item.id!==meta.id?' · 副本':''}</strong><span className="pwm-tag pwm-tag-ded">{meta.portable?"跨栏组件":"中央专用"}</span></div>
      <div className="pwm-compact-right">
       <button className="pwm-mini-btn" title="上移" aria-label={meta.name+" 上移"} type="button" disabled={index===0} onClick={()=>update(item.id,"center",index-1)}><ArrowUp size={13}/></button>
       <button className="pwm-mini-btn" title="下移" aria-label={meta.name+" 下移"} type="button" disabled={index===order.length-1} onClick={()=>update(item.id,"center",index+2)}><ArrowDown size={13}/></button>
       {isIslandCenterPortable(item.id)&&<><button className="pwm-mini-btn" title="移至左栏" aria-label={meta.name+" 移至左栏"} type="button" onClick={()=>update(item.id,"left",layout.left.length)}><ArrowLeft size={13}/></button><button className="pwm-mini-btn" title="移至右栏" aria-label={meta.name+" 移至右栏"} type="button" onClick={()=>update(item.id,"right",layout.right.length)}><ArrowRight size={13}/></button></>}
       {item.id!=="center-post-body"&&<button className="pwm-remove-btn" title="移除" aria-label={meta.name+" 移除"} type="button" onClick={()=>onLayout(removeIslandCenterItem(layout,scope,item.id,sections))}><X size={13}/></button>}
      </div>
     </div>
    })}
  </div>
  {defaultLayout&&<button type="button" className="pwm-reset-btn ws-action" aria-label="恢复中央默认布局" onClick={()=>onLayout(resetIslandCenterLayout(layout,scope,defaultLayout))}><RotateCcw size={14}/>恢复中央默认布局</button>}
 </section>;
}
