export const validLiveHeight=(value:unknown):value is number=>typeof value==='number'&&Number.isInteger(value)&&value>=80&&value<=1200;
export type HeightDecision={commit:false}|{commit:true;value:number|undefined};
export function editHeight(raw:string,finish=false):HeightDecision{
 const text=raw.trim();
 if(text==='')return finish?{commit:true,value:undefined}:{commit:false};
 if(!/^\d{1,8}(?:\.\d{1,4})?$/.test(text))return {commit:false};
 const value=Number(text);if(!Number.isFinite(value))return {commit:false};
 if(value===0)return {commit:true,value:undefined};
 if(finish)return {commit:true,value:Math.max(80,Math.min(1200,Math.round(value)))};
 return validLiveHeight(value)?{commit:true,value}:{commit:false};
}
/** Geometry-only draft changes are carried by the fixed numeric frame protocol,
 * never used to rebuild a native design snapshot. Original draft is untouched. */
export function withoutWorkbenchHeights<T>(projected:T):T{
 const scrub=(value:unknown):unknown=>Array.isArray(value)?value.map(scrub):value&&typeof value==='object'?Object.fromEntries(Object.entries(value).filter(([key])=>key!=='minHeight'&&key!=='centerCardMinHeights').map(([key,nested])=>[key,scrub(nested)])):value;
 return scrub(projected) as T;
}
export type HeightRow={id:string;height:number};
export type CenterHeightSnapshot={cards:HeightRow[];modules:HeightRow[]};
const idOK=(value:unknown):value is string=>typeof value==='string'&&/^[a-z0-9-]{1,80}$/.test(value);
export function makeCenterHeightSnapshot(cards:Record<string,unknown>,modules:readonly {id:string;minHeight?:number}[]):CenterHeightSnapshot{
 return {cards:Object.entries(cards).slice(0,500).flatMap(([id,height])=>idOK(id)&&validLiveHeight(height)?[{id,height}]:[]),modules:modules.slice(0,45).flatMap(({id,minHeight})=>idOK(id)&&validLiveHeight(minHeight)?[{id,height:minHeight}]:[])};
}
