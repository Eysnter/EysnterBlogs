import { Check } from "lucide-react";
import type { IslandColorIntensity } from "../pages/Appearance";
import "./IslandColorIntensityChoices.css";

const choices = [
 { id:"calm", title:"清爽手账", description:"正文优先 · 淡纸底" },
 { id:"journal", title:"手账", description:"局部色彩 · 贴纸" },
 { id:"vivid", title:"缤纷", description:"原有多彩表现" },
] as const;

export function IslandColorIntensityChoices({value, onChange}:{value:IslandColorIntensity;onChange:(value:IslandColorIntensity)=>void}) {
 return <fieldset className="ici-field"><legend>色彩强度</legend>
  <div className="ici-grid">{choices.map(choice=><button type="button" key={choice.id} data-island-intensity={choice.id} aria-pressed={value===choice.id} onClick={()=>onChange(choice.id)}>
   <span className={"ici-sample ici-sample--"+choice.id} aria-hidden="true"><i/><b/><em/></span>
   <span className="ici-choice-text"><strong>{choice.title}</strong><small>{choice.description}</small></span>{value===choice.id&&<Check size={14} className="ici-check" aria-hidden="true"/>}
  </button>)}</div><small className="ici-note">不改变布局、原有色相或自定义卡片背景。</small>
 </fieldset>;
}
