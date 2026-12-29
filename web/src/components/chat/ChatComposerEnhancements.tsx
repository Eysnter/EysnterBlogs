import React,{useEffect,useMemo,useRef,useState} from "react";
import {ALLOWED_IMAGE_TYPES,MAX_IMAGE_SIZE,type ChatAttachment} from "./chat-api";
import {Icon} from "./chat-ui";
import {renderChatMarkdown} from "./chat-rich";
import {useAttachmentResource} from "./chat-attachment-resource";
import "./chat-composer-enhancements.css";

export type ImageQuality="standard"|"original";
export type ComposerFile={file:File;kind:NonNullable<ChatAttachment["kind"]>};
type FileResult={value:ComposerFile|null;error?:string};
const imageExt:Record<string,string>={jpg:"image/jpeg",jpeg:"image/jpeg",png:"image/png",webp:"image/webp",gif:"image/gif"};
const audioTypes=new Set(["audio/wav","audio/wave","audio/x-wav","audio/webm","audio/mp4"]);
const videoTypes=new Set(["video/mp4","video/webm"]);
const fileTypes=new Set(["txt","md","csv","json","log","pdf"]);
const suffix=(file:File)=>file.name.toLowerCase().split(".").pop()||"";
export function classifyComposerFile(file:File,explicit?:ComposerFile["kind"]):FileResult{
 const ext=suffix(file),mime=file.type.toLowerCase();
 // Clipboard screenshots may have no filename/type. Infer only from the existing narrow whitelist.
 let kind=explicit;let source=file;
 if(!kind){
  if(ALLOWED_IMAGE_TYPES.has(mime)||(!mime||mime==="application/octet-stream")&&imageExt[ext])kind="image";
  else if(audioTypes.has(mime)||(!mime||mime==="application/octet-stream")&&["wav","m4a"].includes(ext))kind="audio";
  else if(videoTypes.has(mime)||(!mime||mime==="application/octet-stream")&&["mp4","webm"].includes(ext))kind="video";
  else if(fileTypes.has(ext))kind="file";
 }
 if(!kind)return {value:null,error:"不支持该附件类型，仅支持 JPEG/PNG/WebP/GIF、常规音视频和文本/PDF。"};
 if(kind==="image"||kind==="sticker"){
  if(!ALLOWED_IMAGE_TYPES.has(mime)&&(!mime||mime==="application/octet-stream")&&imageExt[ext]){
   // Normalizing an absent MIME does not transform image pixels or bytes; backend validates the actual container.
   source=new File([file],file.name,{type:imageExt[ext],lastModified:file.lastModified});
  }
  if(!ALLOWED_IMAGE_TYPES.has(source.type)||!source.size||source.size>MAX_IMAGE_SIZE)return {value:null,error:"仅支持 JPG/PNG/WebP/GIF 图片，最大 5 MB。"};
 }
 if(kind==="file"&&!fileTypes.has(ext))return {value:null,error:"仅支持 UTF-8 文本及 PDF 文件。"};
 if(!source.size||source.size>((kind==="audio"||kind==="video")?12:5)*1024*1024)return {value:null,error:"附件大小超出限制或文件为空。"};
 return {value:{file:source,kind}};
}
const hasFiles=(items:DataTransfer|null|undefined)=>!!items&&(Array.from(items.types||[]).includes("Files")||Array.from(items.items||[]).some(a=>a.kind==="file")||items.files.length>0);
export function transferComposerFiles(transfer:DataTransfer):File[]{
 const existing=Array.from(transfer.files||[]);if(existing.length)return existing;
 return Array.from(transfer.items||[]).flatMap(item=>{if(item.kind!=="file")return [];const file=item.getAsFile();return file?[file]:[]});
}
type Options={scope:string;text:string;format:"plain"|"markdown";editor:React.RefObject<HTMLTextAreaElement|null>;canWrite:boolean;canUpload:boolean;uploading:boolean;attachedCount:number;setMarkdown:()=>void;onNotice:(message:string)=>void;onUpload:(items:ComposerFile[],quality:ImageQuality)=>Promise<number>};
/** A scoped keyboard/clipboard/file review controller; no global hooks or direct upload requests. */
export function useChatComposerEnhancements({scope,text,format,editor,canWrite,canUpload,uploading,attachedCount,setMarkdown,onNotice,onUpload}:Options){
 const [preview,setPreview]=useState(false),[dragging,setDragging]=useState(false),[staged,setStaged]=useState<ComposerFile[]>([]),[quality,setQuality]=useState<ImageQuality>("standard"),[confirming,setConfirming]=useState(false);
 const previewRef=useRef<HTMLDivElement>(null),selection=useRef<[number,number]>([0,0]),dragDepth=useRef(0),busy=useRef(false),scopeRef=useRef(scope);scopeRef.current=scope;
 const canStage=canWrite&&canUpload&&!uploading&&!confirming;
 useEffect(()=>{setPreview(false);setStaged([]);setQuality("standard");setDragging(false);dragDepth.current=0;busy.current=false;setConfirming(false)},[scope]);
 useEffect(()=>{if(format!=="markdown")setPreview(false)},[format]);
 const togglePreview=()=>{
  if(!canWrite)return;
  if(preview){setPreview(false);requestAnimationFrame(()=>{const node=editor.current;if(!node)return;node.focus();node.setSelectionRange(Math.min(selection.current[0],node.value.length),Math.min(selection.current[1],node.value.length))});return}
  const node=editor.current;selection.current=[node?.selectionStart??text.length,node?.selectionEnd??text.length];
  if(format!=="markdown")setMarkdown();setPreview(true);requestAnimationFrame(()=>previewRef.current?.focus());
 };
 const closePreview=()=>{if(preview)togglePreview()};
 const keyDown=(event:React.KeyboardEvent)=>{
  if(event.defaultPrevented||event.nativeEvent.isComposing||event.keyCode===229)return false;
  if(!event.altKey&&!event.shiftKey&&(event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==="p"){event.preventDefault();event.stopPropagation();if(!event.repeat)togglePreview();return true}
  if(preview&&event.key==="Escape"){event.preventDefault();event.stopPropagation();closePreview();return true}
  return false;
 };
 const stageFiles=(files:File[],kind?:ComposerFile["kind"])=>{
  if(!files.length)return;
  if(!canStage||busy.current){onNotice(!canWrite?"当前无法发送消息。":!canUpload?"当前房间未开放附件上传。":"正在上传，请稍后添加附件。");return}
  const items:ComposerFile[]=[];const failures:string[]=[];
  for(const file of files){const checked=classifyComposerFile(file,kind);if(checked.value)items.push(checked.value);else if(checked.error)failures.push(checked.error)}
  const slots=Math.max(0,4-attachedCount-staged.length);
  if(items.length>slots)failures.push("每条消息最多四个附件。");
  if(items.length&&slots>0)setStaged(prev=>[...prev,...items].slice(0,Math.max(0,4-attachedCount)));
  if(failures.length)onNotice([...new Set(failures)].join(" "));
 };
 const onPaste=(event:React.ClipboardEvent)=>{const files=transferComposerFiles(event.clipboardData);if(!files.length)return;event.preventDefault();event.stopPropagation();stageFiles(files)};
 const onDragEnter=(event:React.DragEvent)=>{if(!hasFiles(event.dataTransfer))return;event.preventDefault();dragDepth.current++;if(canStage)setDragging(true)};
 const onDragOver=(event:React.DragEvent)=>{if(!hasFiles(event.dataTransfer))return;event.preventDefault();event.dataTransfer.dropEffect=canStage?"copy":"none"};
 const onDragLeave=(event:React.DragEvent)=>{if(!hasFiles(event.dataTransfer)&&!dragging)return;dragDepth.current=Math.max(0,dragDepth.current-1);if(!dragDepth.current)setDragging(false)};
 const onDrop=(event:React.DragEvent)=>{if(!hasFiles(event.dataTransfer))return;event.preventDefault();event.stopPropagation();dragDepth.current=0;setDragging(false);stageFiles(transferComposerFiles(event.dataTransfer))};
 const confirmFiles=async()=>{
  if(!canStage||!staged.length||busy.current)return;
  const snapshot=staged,key=scope;
  busy.current=true;setConfirming(true);
  try{const completed=await onUpload(snapshot,quality);if(scopeRef.current===key){setStaged(snapshot.slice(Math.max(0,Math.min(snapshot.length,completed))));if(completed>=snapshot.length)setQuality("standard")}}
  catch{if(scopeRef.current===key)onNotice("附件上传暂未完成，请检查连接后重试。")}
  finally{if(scopeRef.current===key){busy.current=false;setConfirming(false)}}
 };
 return {preview,previewRef,dragging,togglePreview,closePreview,keyDown,onPaste,onDragEnter,onDragOver,onDragLeave,onDrop,stageFiles,staged,quality,setQuality,confirmFiles,confirming,removeStaged:(index:number)=>{if(!busy.current)setStaged(prev=>prev.filter((_,i)=>i!==index))},cancelStaged:()=>{if(!busy.current){setStaged([]);setQuality("standard")}}};
}
export function ChatMarkdownPreview({text,previewRef,onClose,onKeyDown}:{text:string;previewRef:React.RefObject<HTMLDivElement|null>;onClose:()=>void;onKeyDown:(event:React.KeyboardEvent<HTMLDivElement>)=>void}){
 const html=useMemo(()=>renderChatMarkdown(text),[text]);
 return <div ref={previewRef} className="ec-compose-markdown-preview" tabIndex={0} role="region" aria-label="Markdown 实时预览区域" onKeyDown={onKeyDown}>
  <div className="ec-compose-preview-heading"><strong><span aria-hidden="true">◇</span> Markdown 实时预览</strong><button type="button" className="ec-outline" onClick={onClose}>返回编辑 <small>Esc</small></button></div>
  {text.trim()?<div className="ec-markdown" dangerouslySetInnerHTML={{__html:html}}/>:<p className="ec-muted">暂无文字。返回编辑后即可实时预览 Markdown 内容。</p>}
 </div>
}
function FileThumb({item}:{item:ComposerFile}){
 const [src,setSrc]=useState<string>("");
 useEffect(()=>{if(item.kind!=="image"&&item.kind!=="sticker")return;const url=URL.createObjectURL(item.file);setSrc(url);return()=>{URL.revokeObjectURL(url);setSrc("")}},[item.file,item.kind]);
 return src?<img src={src} alt="本地图片预览"/>:<span className="ec-compose-file-symbol"><Icon name={item.kind==="audio"?"radio":item.kind==="file"?"download":"image"}/></span>
}
export function ComposerPendingAttachments({items,quality,disabled,onQuality,onRemove,onCancel,onConfirm}:{items:ComposerFile[];quality:ImageQuality;disabled:boolean;onQuality:(quality:ImageQuality)=>void;onRemove:(index:number)=>void;onCancel:()=>void;onConfirm:()=>void}){
 if(!items.length)return null;
 const image=items.some(i=>i.kind==="image");
 return <section className="ec-compose-pending" aria-label="本地附件待确认">
  <div className="ec-compose-preview-heading"><strong>附件预览 · {items.length} 个</strong><button className="ec-icon-btn" aria-label="取消待上传附件" type="button" disabled={disabled} onClick={onCancel}><Icon name="close" size={16}/></button></div>
  <div className="ec-compose-pending-grid">{items.map((item,index)=><div className="ec-compose-file-card" key={index+"-"+item.file.name+"-"+item.file.lastModified}><FileThumb item={item}/><div><b title={item.file.name}>{item.file.name||"截图"}</b><small>{(item.file.size/1024).toFixed(0)} KB · 待上传</small></div><button className="ec-icon-btn" type="button" disabled={disabled} aria-label={"移除本地附件 "+(index+1)} onClick={()=>onRemove(index)}><Icon name="close" size={15}/></button></div>)}</div>
  {image&&<label className="ec-compose-quality"><input type="checkbox" checked={quality==="original"} disabled={disabled} onChange={e=>onQuality(e.target.checked?"original":"standard")}/><span><b>高清原尺寸发送</b><small>静态图片无损转 WebP，去除元数据，仍受 5 MB 与安全尺寸限制；不是原始文件。</small></span></label>}
  <div className="ec-compose-pending-actions"><small className="ec-muted">仅上传有权分享的内容。</small><button className="ec-primary" type="button" onClick={onConfirm} disabled={disabled}>{disabled?"上传中…":"添加附件"}</button></div>
 </section>
}
function UploadedFile({attachment,token,onRemove}:{attachment:ChatAttachment;token?:string;onRemove:()=>void}){
 const resource=useAttachmentResource(attachment,token),kind=attachment.kind||"image",image=(kind==="image"||kind==="sticker")&&resource.mime?.startsWith("image/");
 return <div className="ec-compose-file-card">{image&&resource.src?<img src={resource.src} alt="待发送图片"/>:<span className="ec-compose-file-symbol"><Icon name={kind==="audio"?"radio":kind==="file"?"download":"image"}/></span>}<div><b title={attachment.name||""}>{attachment.name||"附件"}</b><small>{(attachment.size/1024).toFixed(0)} KB{attachment.width&&attachment.height?" · "+attachment.width+"×"+attachment.height:""} · 待发送</small></div><button className="ec-icon-btn" aria-label="移除附件" type="button" onClick={onRemove}><Icon name="close" size={15}/></button></div>
}
export function ComposerUploadedAttachments({attachments,token,onRemove}:{attachments:ChatAttachment[];token?:string;onRemove:(id:number)=>void}){
 return attachments.length?<div className="ec-compose-uploaded ec-compose-pending-grid" aria-label="已上传待发送附件">{attachments.map(a=><UploadedFile key={a.id} attachment={a} token={token} onRemove={()=>onRemove(a.id)}/>)}</div>:null
}
