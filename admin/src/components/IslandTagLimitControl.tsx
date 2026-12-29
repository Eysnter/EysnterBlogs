import {useEffect,useState} from "react";
/** Store a per-instance cap, clearing the field restores automatic/default layout. */
export function IslandTagLimitControl({value,center=false,onChange}:{value?:number;center?:boolean;onChange:(value:number|undefined)=>void}){
 const [draft,setDraft]=useState(value===undefined?"":String(value));
 useEffect(()=>setDraft(value===undefined?"":String(value)),[value]);
 const valid=(text:string)=>/^\d+$/.test(text)&&Number(text)>=1&&Number(text)<=50;
 const commit=(raw:string)=>{setDraft(raw);if(valid(raw)&&Number(raw)!==value)onChange(Number(raw))};
 return <div><label className="ws-field">最多展示标签数<input type="number" min={1} max={50} step={1} value={draft} placeholder={center?"默认 12 个":"自动装行"} onChange={e=>commit(e.target.value)} onBlur={()=>{if(!draft.trim()){onChange(undefined);setDraft("")}else if(!valid(draft))setDraft(value===undefined?"":String(value))}} onKeyDown={e=>{if(e.key==="Enter")e.currentTarget.blur()}}/></label><small className="ws-copy-hint">设置 1–50 后不会额外补入其他标签；留空{center?"使用默认 12 个。":"恢复自动智能装行。"} 独立作用于当前组件。</small></div>
}
