import {useEffect,useState} from "react";
import {safeMediaURL,type ChatAttachment} from "./chat-api";
import {downloadName} from "./chat-media";
type Resource={status:"loading"|"ready"|"unavailable";src?:string;mime?:string;filename?:string};
type ResourceState={url:string;token?:string;data:Resource};
const allowed=/^(?:image\/(?:jpeg|png|gif|webp)|audio\/(?:wav|wave|x-wav|webm|mp4|mpeg|ogg)|video\/(?:mp4|webm)|text\/(?:plain|markdown|csv)|application\/(?:pdf|json|octet-stream))$/i;
export function useAttachmentResource(attachment?:ChatAttachment|null,token?:string):Resource{
 const [state,setState]=useState<ResourceState|null>(null);
 const candidate=safeMediaURL(attachment?.url),url=candidate&&Number.isSafeInteger(attachment?.id)&&attachment!.id>0&&new RegExp("^/api/chat/attachments/"+attachment!.id+"/?$").test(candidate)?candidate:undefined;
 useEffect(()=>{
  if(!url)return;
  const controller=new AbortController();let blobUrl:string|undefined;
  const update=(data:Resource)=>{if(!controller.signal.aborted)setState({url,token,data})};
  update({status:"loading"});
  void fetch(url,{signal:controller.signal,credentials:"same-origin",cache:"no-store",redirect:"error",referrerPolicy:"no-referrer",headers:token?{Authorization:"Bearer "+token}:undefined}).then(async res=>{
   const mime=(res.headers.get("content-type")||"").split(";")[0].trim().toLowerCase();
   if(!res.ok||!allowed.test(mime)){update({status:"unavailable"});return}
   const data=await res.blob();if(controller.signal.aborted)return;
   if(!data.size||data.size>12*1024*1024){update({status:"unavailable"});return}
   blobUrl=URL.createObjectURL(data);update({status:"ready",src:blobUrl,mime})
  }).catch(()=>update({status:"unavailable"}));
  return()=>{controller.abort();if(blobUrl)URL.revokeObjectURL(blobUrl)}
 },[url,token]);
 if(!url)return {status:"unavailable"};
 if(state?.url!==url||state.token!==token)return {status:"loading"};
 return state.data.mime?{...state.data,filename:downloadName(attachment?.name,state.data.mime,attachment!.id)}:state.data;
}