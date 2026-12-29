/** Local-only island chat wallpaper preferences. No remote URLs or tracking requests. */
export const CHAT_WALLPAPER_ZONES = ["left", "center", "right", "composer"] as const;
export type ChatWallpaperZone = typeof CHAT_WALLPAPER_ZONES[number];
export type ChatZoneMode = "inherit" | "plain" | "dots" | "paper" | "glow" | "meadow" | "twilight" | "custom";
export type ChatZoneWallpaper = {mode:ChatZoneMode;opacity:number;brightness:number;fit:"cover"|"contain";customImage?:string};
export type ChatZoneWallpapers = Partial<Record<ChatWallpaperZone,ChatZoneWallpaper>>;
export type ChatZoneUpdater = (previous?:ChatZoneWallpapers)=>ChatZoneWallpapers|undefined;
const modes:readonly ChatZoneMode[]=["inherit","plain","dots","paper","glow","meadow","twilight","custom"];
export const CHAT_ZONE_IMAGE_LIMIT=240_000;
// Only locally encoded canvas JPEG/WebP data or fixed, existing Island assets may enter CSS.
const raster=/^data:image\/(?:jpeg;base64,\/9j\/|webp;base64,UklGR)[A-Za-z0-9+/=]+$/;
export const CHAT_ZONE_DEFAULT:ChatZoneWallpaper={mode:"inherit",opacity:.25,brightness:1,fit:"cover"};
const bounded=(input:unknown,lo:number,hi:number,fallback:number)=>typeof input==="number"&&Number.isFinite(input)?Math.max(lo,Math.min(hi,input)):fallback;
const record=(value:unknown):value is Record<string,unknown>=>typeof value==="object"&&value!==null&&!Array.isArray(value);
export function safeChatZoneImage(value:unknown):string|undefined{return typeof value==="string"&&value.length<=CHAT_ZONE_IMAGE_LIMIT&&raster.test(value)?value:undefined}
export function normalizeChatZoneWallpaper(value:unknown):ChatZoneWallpaper {
 if(!record(value))return {...CHAT_ZONE_DEFAULT};
 const customImage=safeChatZoneImage(value.customImage);
 const candidate=modes.includes(value.mode as ChatZoneMode)?value.mode as ChatZoneMode:"inherit";
 return {mode:candidate==="custom"&&!customImage?"inherit":candidate,opacity:bounded(value.opacity,0,.8,.25),brightness:bounded(value.brightness,.6,1.3,1),fit:value.fit==="contain"?"contain":"cover",...(customImage?{customImage}:{})}
}
export function readChatZoneWallpapers(value:unknown):ChatZoneWallpapers|undefined{
 if(!record(value))return undefined;
 const out:ChatZoneWallpapers={};for(const zone of CHAT_WALLPAPER_ZONES)if(Object.prototype.hasOwnProperty.call(value,zone)&&record(value[zone]))out[zone]=normalizeChatZoneWallpaper(value[zone]);
 return Object.keys(out).length?out:undefined
}
const images={meadow:"/images/eysnter-island/wallpaper-meadow.webp",twilight:"/images/eysnter-island/wallpaper-twilight.webp"} as const;
type Layer={image:string;size:string;repeat:string};
export function chatZoneLayer(input:ChatZoneWallpaper):Layer{
 const v=normalizeChatZoneWallpaper(input);
 switch(v.mode){
 case "dots":return {image:"radial-gradient(circle,color-mix(in srgb,var(--chat-accent) 48%,transparent) 1.4px,transparent 1.4px)",size:"18px 18px",repeat:"repeat"};
 case "paper":return {image:"linear-gradient(to right,var(--chat-line) 1px,transparent 1px),linear-gradient(var(--chat-line) 1px,transparent 1px)",size:"24px 24px,24px 24px",repeat:"repeat"};
 case "glow":return {image:"radial-gradient(ellipse at 20% 18%,oklch(.8 .13 var(--chat-hue)),transparent 70%),radial-gradient(ellipse at 85% 85%,oklch(.74 .12 calc(var(--chat-hue) + 70)),transparent 75%)",size:"cover",repeat:"no-repeat"};
 case "meadow":case "twilight":return {image:'url("'+images[v.mode]+'")',size:v.fit,repeat:"no-repeat"};
 case "custom":return {image:'url("'+v.customImage+'")',size:v.fit,repeat:"no-repeat"};
 default:return{image:"none",size:"cover",repeat:"no-repeat"};
 }
}
export function chatZoneWallpaperAttrs(input?:ChatZoneWallpapers):Record<string,string>{
 const zones=readChatZoneWallpapers(input),result:Record<string,string>={};for(const z of CHAT_WALLPAPER_ZONES){const v=zones?.[z];if(v&&v.mode!=="inherit")result["data-chat-zone-"+z]=v.mode}return result
}
/** CSS uses a veil over the image, not opacity/filter on content or interactive children. */
export function chatZoneWallpaperStyle(input?:ChatZoneWallpapers):Record<string,string|number>{
 const result:Record<string,string|number>={},zones=readChatZoneWallpapers(input);
 for(const z of CHAT_WALLPAPER_ZONES){
  const v=zones?.[z];if(!v||v.mode==="inherit")continue;const l=chatZoneLayer(v),prefix="--cz-"+z+"-";
  const base=z==="left"||z==="right"?"var(--chat-rail)":z==="composer"?"var(--chat-input,var(--chat-surface))":"var(--chat-surface)";
  const overlay=v.brightness<1?"rgba(0,0,0,"+(1-v.brightness).toFixed(3)+")":"rgba(255,255,255,"+(v.brightness-1).toFixed(3)+")";
  result[prefix+"base"]=base;result[prefix+"image"]=l.image==="none"?"none":"linear-gradient(color-mix(in srgb,"+base+" "+Math.round((1-v.opacity)*100)+"%,transparent),color-mix(in srgb,"+base+" "+Math.round((1-v.opacity)*100)+"%,transparent)),linear-gradient("+overlay+","+overlay+"),"+l.image;
  result[prefix+"size"]="cover,cover,"+l.size;result[prefix+"repeat"]="no-repeat,no-repeat,"+l.repeat;
 }return result
}
/** Downscale a local raster file on-device. Four bounded slots coexist with the legacy global preference. */
export async function encodeChatZoneFile(file:File):Promise<string>{
 if(!["image/png","image/jpeg","image/webp"].includes(file.type)||file.size>10*1024*1024||file.size===0)throw Error("仅支持 10 MB 以内的 PNG/JPEG/WebP 图片");
 const url=URL.createObjectURL(file);const img=new Image();
 try{
  await new Promise<void>((resolve,reject)=>{img.onload=()=>resolve();img.onerror=()=>reject(Error("图片无法读取，请换一张"));img.src=url});
  if(!img.naturalWidth||!img.naturalHeight||img.naturalWidth*img.naturalHeight>40_000_000)throw Error("图片尺寸过大，请先缩小");
  const canvas=document.createElement("canvas"),ctx=canvas.getContext("2d");if(!ctx)throw Error("浏览器不支持图像预览");
  let scale=Math.min(1,1280/Math.max(img.naturalWidth,img.naturalHeight));
  for(const quality of [.85,.69,.53,.43]){
   canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));ctx.drawImage(img,0,0,canvas.width,canvas.height);
   const data=canvas.toDataURL("image/webp",quality);const valid=safeChatZoneImage(data);if(valid)return valid;
   const jpeg=safeChatZoneImage(canvas.toDataURL("image/jpeg",quality));if(jpeg)return jpeg;scale*=.78;
  }throw Error("压缩后仍过大，请选用更小的图片");
 }finally{URL.revokeObjectURL(url)}
}
