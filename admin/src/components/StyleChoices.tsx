import { useId, type KeyboardEvent } from 'react';
import { Check } from 'lucide-react';
import { StyleThumbnail } from './StyleThumbnail';
import {useWidgetStudioPublicPreview} from '../utils/widgetStudioPublicPreview';
import './StyleChoices.css';

type Option<V extends string>={value:V;label:string;desc?:string};
type Props<V extends string>={kind:string;label:string;options:ReadonlyArray<Option<V>>;value:V;onChange:(v:V)=>void;compact?:boolean};
/** Local-only appearance choice. Parent decides whether this is a dialog draft or a page draft. */
export function StyleChoices<V extends string>({kind,label,options,value,onChange,compact=false}:Props<V>){
  const uid=useId(),matched=options.some(o=>o.value===value);
  const preview=useWidgetStudioPublicPreview('home',kind==='island-profile'?{theme:{siteTheme:'island-journal'}}:undefined,'desktop',kind==='profile'||kind==='island-profile'||kind==='brand');
  function onKey(e:KeyboardEvent<HTMLButtonElement>,i:number){
    const k=e.key;
    if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].includes(k))return;
    const group=e.currentTarget.parentElement;if(!group)return;
    e.preventDefault();const buttons=Array.from(group.querySelectorAll<HTMLButtonElement>('button[data-style-value]'));
    const n=Math.min(buttons.length,options.length);if(n===0)return;
    // auto-fit includes collapsed 0px tracks. Measure actual first-row buttons,
    // not the serialized track count, and always wrap negative indices safely.
    const firstTop=buttons[0].getBoundingClientRect().top;
    const firstRow=buttons.filter(button=>Math.abs(button.getBoundingClientRect().top-firstTop)<1).length;
    const cols=firstRow>0&&firstRow<n?firstRow:1;
    const step=k==='ArrowLeft'?-1:k==='ArrowRight'?1:k==='ArrowUp'?-cols:cols;
    const dest=k==='Home'?0:k==='End'?n-1:((i+step)%n+n)%n;
    const option=options[dest];if(!option)return;
    buttons[dest]?.focus();onChange(option.value);
  }
  return <div className={'style-choices'+(compact?' sc-compact':'')} role="group" aria-label={label}>
    {options.map((o,i)=>{const selected=o.value===value;return <button type="button" className={'sc-choice'+(selected?' active':'')} key={o.value}
      data-style-kind={kind} data-style-value={o.value} aria-pressed={selected} aria-label={o.label}
      aria-describedby={o.desc?uid+'-'+i:undefined} tabIndex={selected||(!matched&&i===0)?0:-1}
      onKeyDown={e=>onKey(e,i)} onClick={()=>onChange(o.value)}>
      <span className="sc-art" aria-hidden="true"><StyleThumbnail kind={kind} value={o.value} preview={preview}/></span>
      {selected&&<span className="sc-tick" aria-hidden="true"><Check size={12} strokeWidth={3}/></span>}
      <strong>{o.label}</strong>{o.desc&&<small id={uid+'-'+i} className={compact?'sc-sr':''}>{o.desc}</small>}
    </button>})}
  </div>
}
