import React,{useEffect,useRef,useState} from "react";
import {Modal} from "./chat-ui";
import "./chat-avatar-crop.css";

const INPUT_LIMIT=5*1024*1024,PIXEL_LIMIT=16_000_000,OUTPUT_LIMIT=60*1024,EXPORT_SIZE=256;
const IMAGE_TYPES=new Set(["image/png","image/jpeg","image/webp"]);
type Point={x:number;y:number};
type CropImage={url:string;width:number;height:number;element:HTMLImageElement};
export type AvatarCrop={base64:string;preview:string};
const clamp=(n:number,max:number)=>Math.max(-max,Math.min(max,n));
function layout(width:number,height:number,zoom:number){
 const scale=zoom/Math.min(width,height);return {width:width*scale,height:height*scale,scale};
}
export function cropPosition(width:number,height:number,zoom:number,pan:Point):Point{
 const size=layout(width,height,zoom);
 return {x:clamp(pan.x,(size.width-1)/2),y:clamp(pan.y,(size.height-1)/2)};
}
export function cropSource(width:number,height:number,zoom:number,pan:Point){
 const {scale}=layout(width,height,zoom),p=cropPosition(width,height,zoom,pan),side=1/scale;
 return {x:Math.max(0,Math.min(width-side,(width-side)/2-p.x/scale)),y:Math.max(0,Math.min(height-side,(height-side)/2-p.y/scale)),side};
}
export default function ChatAvatarCrop({onApply,onClose}:{onApply:(avatar:AvatarCrop)=>void;onClose:()=>void}){
 const input=useRef<HTMLInputElement>(null),stage=useRef<HTMLDivElement>(null),selected=useRef<string|null>(null),generation=useRef(0),drag=useRef<{id:number;x:number;y:number;origin:Point;size:number}|null>(null);
 const [image,setImage]=useState<CropImage|null>(null),[zoom,setZoom]=useState(1),[pan,setPan]=useState<Point>({x:0,y:0}),[error,setError]=useState(""),[busy,setBusy]=useState(false),[over,setOver]=useState(false);
 useEffect(()=>()=>{generation.current++;if(selected.current)URL.revokeObjectURL(selected.current);selected.current=null},[]);
 function reset(){setZoom(1);setPan({x:0,y:0})}
 async function choose(file:File|undefined){
  if(!file)return;setError("");
  if(!IMAGE_TYPES.has(file.type)||file.size<=0||file.size>INPUT_LIMIT){setError("请选择 5 MB 以内的 PNG、JPEG 或 WebP 图片。");return}
  const request=++generation.current,url=URL.createObjectURL(file),element=new Image();setBusy(true);
  try{element.src=url;await element.decode();if(request!==generation.current){URL.revokeObjectURL(url);return}
   const width=element.naturalWidth,height=element.naturalHeight;
   if(width<32||height<32||width*height>PIXEL_LIMIT)throw Error("图片边长至少 32 像素，且不超过 1600 万像素。");
   if(selected.current)URL.revokeObjectURL(selected.current);selected.current=url;setImage({url,width,height,element});reset();
  }catch(e){URL.revokeObjectURL(url);if(request===generation.current)setError(e instanceof Error?e.message:"无法读取此图片。")}
  finally{if(request===generation.current)setBusy(false)}
 }
 function changeZoom(next:number){if(!image)return;const z=Math.min(3,Math.max(1,next));const ratio=z/zoom;setPan(p=>cropPosition(image.width,image.height,z,{x:p.x*ratio,y:p.y*ratio}));setZoom(z)}
 function nudge(x:number,y:number){if(image)setPan(p=>cropPosition(image.width,image.height,zoom,{x:p.x+x,y:p.y+y}))}
 function apply(){
  if(!image||busy)return;setError("");try{
   const canvas=document.createElement("canvas");canvas.width=canvas.height=EXPORT_SIZE;
   const ctx=canvas.getContext("2d");if(!ctx)throw Error("当前浏览器不支持图片裁剪。");
   const crop=cropSource(image.width,image.height,zoom,pan);
   ctx.drawImage(image.element,crop.x,crop.y,crop.side,crop.side,0,0,EXPORT_SIZE,EXPORT_SIZE);
   let preview="";
   for(const quality of [.9,.78,.66,.54,.42]){preview=canvas.toDataURL("image/webp",quality);if(preview.startsWith("data:image/webp;base64,")&&preview.split(",")[1].length<=OUTPUT_LIMIT*4/3)break;preview=""}
   // Older browsers lacking WebP encoders can export JPEG; fill the transparent
   // parts before encoding so the fallback never becomes a black avatar.
   if(!preview){ctx.globalCompositeOperation="destination-over";ctx.fillStyle="#fff";ctx.fillRect(0,0,EXPORT_SIZE,EXPORT_SIZE);
    for(const quality of [.88,.68,.48]){preview=canvas.toDataURL("image/jpeg",quality);if(preview.startsWith("data:image/jpeg;base64,")&&preview.split(",")[1].length<=OUTPUT_LIMIT*4/3)break;preview=""}}
   if(!preview)throw Error("无法生成 60 KB 以内的头像，请换一张图片。");
   onApply({preview,base64:preview.split(",")[1]});
  }catch(e){setError(e instanceof Error?e.message:"裁剪失败，请重试。")}
 }
 const size=image?layout(image.width,image.height,zoom):null;
 return <Modal title="裁剪头像" subtitle="照片仅在本机处理，保存资料前不会上传。" className="ec-avatar-crop-dialog" onClose={onClose}>
  <div className="ec-avatar-crop-body">
   <input ref={input} id="ec-avatar-file" type="file" accept="image/png,image/jpeg,image/webp" className="ec-avatar-input" aria-label="选择本地图片" onChange={e=>{void choose(e.target.files?.[0]);e.target.value=""}}/>
   <div className={"ec-avatar-drop"+(over?" is-over":"")} onDragOver={e=>{e.preventDefault();setOver(true)}} onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node|null))setOver(false)}} onDrop={e=>{e.preventDefault();setOver(false);void choose(e.dataTransfer.files?.[0])}}>
    <button className="ec-outline" type="button" disabled={busy} onClick={()=>input.current?.click()}>{image?"更换图片":"选择本地图片"}</button><small>或拖入图片 · PNG / JPEG / WebP · 最大 5 MB</small>
   </div>
   {image&&size&&<>
    <div className="ec-avatar-workspace"><div><div ref={stage} className="ec-avatar-stage" role="group" aria-label="头像裁剪位置，方向键可微调" tabIndex={0}
     onKeyDown={e=>{const step=e.shiftKey ? .05 : .015;if(e.key==="ArrowLeft"){e.preventDefault();nudge(-step,0)}else if(e.key==="ArrowRight"){e.preventDefault();nudge(step,0)}else if(e.key==="ArrowUp"){e.preventDefault();nudge(0,-step)}else if(e.key==="ArrowDown"){e.preventDefault();nudge(0,step)}}}
     onPointerDown={e=>{if(e.button!==0||drag.current)return;e.preventDefault();e.currentTarget.focus();const width=e.currentTarget.clientWidth;if(!width)return;drag.current={id:e.pointerId,x:e.clientX,y:e.clientY,origin:pan,size:width};e.currentTarget.setPointerCapture(e.pointerId)}}
     onPointerMove={e=>{const d=drag.current;if(d?.id===e.pointerId)setPan(cropPosition(image.width,image.height,zoom,{x:d.origin.x+(e.clientX-d.x)/d.size,y:d.origin.y+(e.clientY-d.y)/d.size}))}}
     onPointerUp={e=>{if(drag.current?.id===e.pointerId)drag.current=null}} onPointerCancel={()=>{drag.current=null}} onLostPointerCapture={()=>{drag.current=null}}>
      <img draggable={false} src={image.url} alt="" style={{width:size.width*100+"%",height:size.height*100+"%",left:50+pan.x*100+"%",top:50+pan.y*100+"%"}}/><span className="ec-avatar-mask" aria-hidden="true"/>
     </div><small className="ec-muted">拖动照片，让主体位于圆形区域内</small></div>
     <div className="ec-avatar-sample"><div className="ec-avatar-round-preview" aria-label="圆形头像预览"><img alt="" src={image.url} style={{width:size.width*100+"%",height:size.height*100+"%",left:50+pan.x*100+"%",top:50+pan.y*100+"%"}}/></div><small>聊天头像预览</small></div></div>
    <label className="ec-avatar-zoom">缩放 <output>{Math.round(zoom*100)}%</output><input type="range" min={1} max={3} step={.01} value={zoom} aria-label="头像缩放" onChange={e=>changeZoom(Number(e.target.value))}/></label>
    <button type="button" className="ec-outline" onClick={reset}>重置裁剪</button>
   </>}
   {error&&<p role="alert" className="ec-error">{error}</p>}
   <div className="ec-avatar-actions"><button className="ec-outline" type="button" onClick={onClose}>取消</button><button className="ec-primary" type="button" disabled={!image||busy} onClick={apply}>使用此头像</button></div>
  </div>
 </Modal>
}