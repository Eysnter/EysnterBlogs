import React,{useState} from "react";
import {createRoot} from "react-dom/client";
import {IslandSideWidgets} from "../../src/components/island-journal/IslandSideWidgets";
import {IslandSeasonStyleControls} from "../../../admin/src/components/IslandSeasonStyleControls";
import {liveAppearanceDraft} from "../../../admin/src/utils/appearanceLiveDocument";
import {widgetInstanceOptions} from "../../src/utils/page-widgets";
const time=Date.parse("2026-12-27T04:00:00Z");
const base=[{id:"calendar",slot:"top"},{id:"greeting-card",slot:"top"},{id:"time-progress",slot:"top"},{id:"quote",slot:"top"}] as any[];
const profile={name:"Eysnter",greetingSignature:"把今天写进小岛日记。",bio:"Fixture"};
const data:any={language:"zh-CN",profile,stats:{},categories:[],tags:[],series:[],calendarEvents:[{title:"冬至手记",date:"2026-12-22",url:"#winter"},{title:"小岛日记",date:"2026-12-27",url:"#today"}],recentComments:[],latestMoments:[],musicTracks:[],customWidgets:[],leftWidgets:[],rightWidgets:[]};
function Fixture(){const [items,setItems]=useState(()=>{try{return JSON.parse(localStorage.getItem("season-fixture")||"null")||base}catch{return base}});return <div className="season-fixture"><main className="season-controls">{items.slice(0,3).map((item:any)=><IslandSeasonStyleControls key={item.id} item={item} onChange={patch=>setItems((xs:any[])=>xs.map(x=>x.id===item.id?{...x,...patch}:x))}/>)}<button id="save-style" onClick={()=>{const projected=liveAppearanceDraft({theme:{siteTheme:"island-journal"},island:{musicPlayerStyle:"turntable"},islandPageWidgets:{home:{left:items,right:[]}}} as any) as any;if(projected.island.musicPlayerStyle!=="turntable")throw Error("music style dropped by native preview projection");localStorage.setItem("season-fixture",JSON.stringify(projected.islandPageWidgets.home.left));document.body.dataset.saved="true"}}>保存模拟</button></main><section className="season-cards">{items.map((item:any)=><div key={item.id} data-fixture-widget={item.id}><IslandSideWidgets item={{...item,...widgetInstanceOptions(item,item.id)}} data={data} initialNow={time}/></div>)}</section></div>}
createRoot(document.getElementById("app")!).render(<Fixture/>)
