import {RotateCcw} from 'lucide-react';
import type {PageWidgetItem} from '../utils/pageWidgetsCatalog';
import './IslandClockStyleControls.css';
type Props={item:PageWidgetItem;onChange:(patch:Partial<PageWidgetItem>)=>void};
const configs={
 calendar:{key:'calendarStyle',name:'日历样式',options:[['writing','创作日历'],['lunar','农历节气']]},
 'greeting-card':{key:'greetingStyle',name:'问候卡样式',options:[['classic','经典问候'],['postcard','四季明信片']]},
 'time-progress':{key:'timeProgressStyle',name:'时间进度样式',options:[['bars','四段进度'],['year-ring','年度年环']]},
} as const;
function Mini({id,second}:{id:string;second:boolean}){
 return <svg viewBox="0 0 108 73" className="island-clock-mini" aria-hidden="true"><rect x="3" y="3" width="102" height="67" rx="8" fill="#f6eee0" stroke="#d8c9ad"/><rect x="10" y="10" rx="2" width="42" height="4" fill="#8aa593"/>
 {id==='calendar'?<g>{Array.from({length:14},(_,i)=><g key={i} transform={"translate("+(12+(i%7)*12)+","+(20+Math.floor(i/7)*20)+")"}><rect width="9" height="15" rx="2" fill={i===3?"#b4d5c1":"#fef9f0"}/><text x="4.5" y="7" fill="#697b72" fontSize="5" textAnchor="middle">{i+1}</text>{second?<path d="M2 10h5m-5 2h5" stroke="#a6b7a8" strokeWidth=".8"/>:<circle cx="4.5" cy="11" r="1" fill="#78ab98"/>}</g>)}</g>:id==='greeting-card'?<><path d="M12 26h52M12 35h45M12 44h42M12 53h30" stroke="#aab8aa" strokeWidth="2" strokeLinecap="round"/>{second&&<g transform="translate(72 22)"><rect width="25" height="35" rx="3" fill="#dbe9dc" stroke="#9ab49c" strokeDasharray="2 2"/><path d="M8 27q1-15 11-18-1 14-11 18m0 3 12-18" fill="none" stroke="#56816a" strokeWidth="1.6"/></g>}</>:second?<><circle cx="29" cy="38" r="15" fill="none" stroke="#dbcec1" strokeWidth="4"/><circle cx="29" cy="38" r="15" fill="none" stroke="#79ad92" strokeDasharray="55 95" strokeWidth="4" transform="rotate(-90 29 38)"/>{[0,1,2].map((_,i)=><g key={i} transform={"translate(54 "+(26+i*11)+")"}><rect width="43" height="5" rx="2.5" fill="#e6dbcf"/><rect width={18+i*8} height="5" rx="2.5" fill="#93b8a7"/></g>)}</>:<>{[0,1,2,3].map((_,i)=><g key={i} transform={"translate(12 "+(23+i*10)+")"}><rect width="84" height="5" rx="2.5" fill="#e6dbcf"/><rect width={26+i*14} height="5" rx="2.5" fill="#93b8a7"/></g>)}</>}
 </svg>
}
export function IslandSeasonStyleControls({item,onChange}:Props){
 const cfg=configs[item.id as keyof typeof configs];if(!cfg)return null;
 const selected=item[cfg.key]||cfg.options[0][0];const change=(value:string)=>onChange({[cfg.key]:value} as Partial<PageWidgetItem>);
 return <section className="island-clock-style-controls"><div className="island-clock-style-head"><strong>{cfg.name}</strong><button type="button" className="island-clock-reset" aria-label={"恢复"+cfg.name+"默认"} disabled={selected===cfg.options[0][0]} onClick={()=>change(cfg.options[0][0])}><RotateCcw size={13}/>默认</button></div>
 <div role="group" aria-label={cfg.name} className="island-clock-style-grid">{cfg.options.map(([value,label],i)=><button key={value} type="button" data-island-season-style-choice={value} aria-pressed={selected===value} onClick={()=>change(value)}><Mini id={item.id} second={i===1}/><span>{label}</span></button>)}</div>
 <small style={{fontSize:11,color:'var(--text-secondary)'}}>{item.id==='calendar'?'农历按真实日期；节气已核验 2023–2028 年，不显示未核验节气。':item.id==='time-progress'?'以北京时间计算实时进度。':'按北京时间的日历月份切换季节来信。'}</small></section>
}
