import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import 'animal-island-ui/style';
import {IslandWeatherStyleControls} from '../../../admin/src/components/IslandWeatherStyleControls';
import {IslandWeatherWidget} from '../../src/components/island-journal/IslandWeatherWidget';
import type {WeatherLocationMode} from '../../src/components/island-journal/island-weather';
type Settings={weatherStyle:'simple'|'detailed';weatherLocationMode:WeatherLocationMode;weatherRegion:string};
const defaults:Settings={weatherStyle:'simple',weatherLocationMode:'current',weatherRegion:''};
const t=(s:string)=>s;
function Fixture(){const [saved,setSaved]=useState<Settings>(()=>JSON.parse(localStorage.getItem('fixture-weather')||'null')||defaults),[draft,setDraft]=useState(saved),[publicView,setPublicView]=useState(false);const change=(p:Partial<Settings>)=>setDraft(v=>({...v,...p}));return <main style={{display:'grid',gap:12,maxWidth:650,margin:'20px auto',padding:12}}><IslandWeatherStyleControls value={draft.weatherStyle} onChange={weatherStyle=>change({weatherStyle})} locationMode={draft.weatherLocationMode} region={draft.weatherRegion} onLocationChange={change}/><button onClick={()=>{setSaved(draft);localStorage.setItem('fixture-weather',JSON.stringify(draft))}}>保存测试配置</button><button onClick={()=>setPublicView(v=>!v)}>切换测试前台</button><section aria-label="工作台预览"><IslandWeatherWidget t={t} isPreview style={draft.weatherStyle} locationMode={draft.weatherLocationMode} selectedRegion={draft.weatherRegion}/></section>{publicView&&<section aria-label="实际前台"><IslandWeatherWidget t={t} style={saved.weatherStyle} locationMode={saved.weatherLocationMode} selectedRegion={saved.weatherRegion}/></section>}</main>}
createRoot(document.getElementById('fixture')!).render(<Fixture/>);
