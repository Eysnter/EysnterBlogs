import {useEffect,useRef,useState} from 'react';
import {editHeight} from '../utils/workbenchLiveHeight';
export default function LiveHeightInput({value,placeholder,onChange}:{value?:number;placeholder:string;onChange:(value?:number)=>void}){
 const [raw,setRaw]=useState(value===undefined?'':String(value));
 const focused=useRef(false),committed=useRef(value);
 useEffect(()=>{committed.current=value;if(!focused.current)setRaw(value===undefined?'':String(value))},[value]);
 const send=(text:string,finish=false)=>{const result=editHeight(text,finish);if(!result.commit)return false;if(result.value!==committed.current){committed.current=result.value;onChange(result.value)}return true};
 return <input type="number" min={0} max={1200} step={1} value={raw} placeholder={placeholder} onFocus={()=>{focused.current=true}} onChange={e=>{const text=e.currentTarget.value;setRaw(text);send(text)}} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();e.currentTarget.blur()}}} onBlur={e=>{focused.current=false;send(e.currentTarget.value,true);setRaw(committed.current===undefined?'':String(committed.current))}}/>;
}
