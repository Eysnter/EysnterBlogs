import type {Dispatch,SetStateAction} from 'react';
import type {AppearanceSettings} from '../pages/Appearance';
import {InspectorDefault} from './InspectorDefaults';
const options=[{value:'all-open',label:'全部展开'},{value:'latest-year',label:'仅展开最新年份'},{value:'collapsed',label:'全部收起'}] as const;
export function IslandArchiveControls({settings,setSettings}:{settings:AppearanceSettings;setSettings:Dispatch<SetStateAction<AppearanceSettings>>}){
 return <section className="ws-ctx-controls"><h5>归档页 · 年月折叠</h5><small>仅影响海岛归档的初始折叠；访客仍可以独立展开年份和月份。可在上方选择「归档页预览」。</small><label className="ws-field"><span>归档初始展开方式</span><select aria-label="归档初始展开方式" value={settings.island.archiveDefaultFold} onChange={e=>{const mode=e.currentTarget.value;setSettings(p=>({...p,island:{...p.island,archiveDefaultFold:mode==='latest-year'||mode==='collapsed'?mode:'all-open'}}))}}>{options.map(o=><option value={o.value} key={o.value}>{o.label}</option>)}</select></label><InspectorDefault path="island.archiveDefaultFold" label="归档初始展开方式" choices={options}/></section>
}