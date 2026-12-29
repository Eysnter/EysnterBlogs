import React,{useEffect,useState} from "react";
import {Card,Tag} from "animal-island-ui";
import {IslandIcon} from "./IslandIcon";
import {sharedIslandWeather,weatherRegion,type IslandWeather,type WeatherLocationMode,type WeatherLocationResult} from "./island-weather";
import "./island-weather.css";
type Style="simple"|"detailed";
type Props={title?:string;isPreview?:boolean;simulated?:boolean;style?:Style;locationMode?:WeatherLocationMode;selectedRegion?:string;t:(text:string)=>string};
function WeatherGlyph({condition}:{condition:string}){
 const wet=/雨|rain|shower|drizzle|storm|thunder/i.test(condition),snow=/雪|snow|sleet/i.test(condition),cloud=/云|阴|雾|霾|cloud|overcast|mist|fog|haze/i.test(condition);
 if(!condition)return <IslandIcon name="map-pin" size={38}/>;
 if(!wet&&!snow&&!cloud)return /晴|sunny|clear/i.test(condition)?<IslandIcon name="sun" size={38}/>:<IslandIcon name="cloud-sun" size={38}/>;
 return <svg width="38" height="38" viewBox="0 0 40 40" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M10 26h20a7 7 0 0 0 0-14h-2A10 10 0 0 0 9 14a6 6 0 0 0 1 12Z" fill="var(--ij-paper,#f6f3e7)"/>{wet&&<path d="m13 30-2 5m10-5-2 5m10-5-2 5"/>}{snow&&<path d="M13 30v5m-2-2.5h4m8-2.5v5m-2-2.5h4m7-2.5v5m-2-2.5h4"/>}</svg>;
}
const demoWeather:IslandWeather={location:"示例海岛",temperature:"23°C",condition:"晴间多云",metrics:[{label:"体感温度",value:"24°C"},{label:"湿度",value:"66%"},{label:"风力",value:"东北 2级"},{label:"空气质量",value:"49 · 优"}],forecast:[{date:"2026-01-20",condition:"晴",high:"26°C",low:"19°C",rain:"10%",sunrise:"07:15",sunset:"17:49"},{date:"2026-01-21",condition:"多云",high:"24°C",low:"18°C",rain:"30%",sunrise:"07:15",sunset:"17:50"},{date:"2026-01-22",condition:"小雨",high:"22°C",low:"17°C",rain:"70%",sunrise:"07:15",sunset:"17:51"}],reportTime:""};
export function IslandWeatherWidget({title,isPreview=false,simulated=false,style="simple",locationMode="current",selectedRegion,t}:Props){
 const configuredRegion=weatherRegion(selectedRegion),mode=locationMode==="region"?"region":"current";
 const [result,setResult]=useState<WeatherLocationResult|null>(null),[loading,setLoading]=useState(!isPreview&&!simulated),[retry,setRetry]=useState(0);
 const weather=simulated?{...demoWeather,location:mode==="region"&&configuredRegion?configuredRegion:demoWeather.location}:result?.weather;
 const detailed=style==="detailed",region=weather?.location,displayRegion=region||(mode==="region"?configuredRegion:"");
 useEffect(()=>{if(isPreview||simulated)return;let cancelled=false;setLoading(true);setResult(null);sharedIslandWeather({mode,region:configuredRegion,requestLocation:mode==="current"&&retry>0},retry>0).then(d=>{if(!cancelled){setResult(d);setLoading(false)}});return()=>{cancelled=true}},[isPreview,simulated,mode,configuredRegion,retry]);
 const reasons:Record<string,string>={permission:"尚未授权浏览器定位",denied:"定位权限已拒绝，请在浏览器站点设置中开启",unsupported:"当前浏览器或页面不支持定位（需要 HTTPS 或 localhost）",unavailable:"未能获取设备位置",timeout:"定位超时",network:"天气服务暂不可用","empty-region":"请在组件设置填写地区"};
 const reason=result?.reason?reasons[result.reason]:"";
 const status=simulated?"模拟数据 · "+weather?.condition:isPreview?(mode==="region"?(configuredRegion?t("自选地区预览 · 不请求天气"):t("请填写自选地区")):t("当前位置预览 · 不请求定位")):loading?t("正在获取天气"):region?weather?.condition||t("暂无实时观测"):t(reason||"暂无天气数据");
 const locationNote=isPreview||simulated?"":result?.source==="position"?"浏览器定位 · 已按约 10 公里网格粗化":result?.source==="ip"?`${reason||"未使用设备定位"} · 当前为 IP 粗略估算，代理可能导致偏移`:result?.source==="region"?`自选地区：${configuredRegion} · 显示服务实际返回的地区`:mode==="region"&&configuredRegion?`自选地区：${configuredRegion} · 暂无天气`:"";
 const today=weather?.forecast[0];
 return <Card pattern="app-blue" className="ij-widget-card ij-weather-widget" data-island-weather-style={style} data-island-weather-location={region?"known":"unavailable"} data-island-weather-source={simulated?"simulated":isPreview?"preview":result?.source||"none"} data-island-weather-mode={mode}>
  <div className="ij-widget-head ij-weather-head">
   <span className="ij-widget-head-title"><IslandIcon name="cloud-sun" size={18}/><span>{title||t("岛屿晴雨表")}</span></span>
   <Tag size="small" variant="soft" color="app-blue"><span className="ij-weather-place" title={displayRegion||status}>{displayRegion||t("未定位")}</span></Tag>
  </div>
  <div className="ij-weather-current" aria-live="polite">
   <div className="ij-weather-reading">
    <div className="ij-weather-temp">{weather?.temperature||"—"}</div>
    <div className="ij-weather-status">{status}</div>
    {detailed&&today&&(today.high||today.low)&&<div className="ij-weather-high-low">{today.high&&<span>{t("高温")} {today.high}</span>}{today.low&&<span>{t("低温")} {today.low}</span>}</div>}
   </div>
   <span className="ij-weather-glyph"><WeatherGlyph condition={weather?.condition||""}/></span>
  </div>
  {locationNote&&<small className="ij-weather-location-note" role="status" title={locationNote}>{t(locationNote)}</small>}
  {!isPreview&&!simulated&&!loading&&((mode==="current"&&result?.source!=="position")||(!region&&mode==="region"&&!!configuredRegion))&&<button className="ij-weather-retry" type="button" onClick={()=>setRetry(n=>n+1)}>{t(mode==="current"?"使用当前位置":"重新获取")}</button>}
  {detailed&&<details className="ij-weather-detail" open={isPreview||undefined}>
   <summary className="ij-weather-expand">{t("详细天气预报")}<IslandIcon name="chevron-down" size={15}/></summary>
   <div className="ij-weather-detail-body">
    {weather&&weather.forecast.length>0?<div className="ij-weather-days">{weather.forecast.map(day=><div className="ij-weather-day" key={day.date}><time dateTime={day.date}>{/^\d{4}-\d{2}-\d{2}$/.test(day.date)?day.date.slice(5):day.date}</time><span className="ij-weather-day-condition">{day.condition||"—"}</span><span className="ij-weather-day-range">{day.low||"—"} / {day.high||"—"}</span>{day.rain&&<small>{t("降水概率")} {day.rain}</small>}</div>)}</div>:<div className="ij-weather-empty">{isPreview?t("定位成功后显示未来天气预报"):t("暂无当地逐日预报")}</div>}
    <div className="ij-weather-metrics" aria-label={t("实时气象指标")}>{(isPreview?[{label:"体感温度",value:"—"},{label:"湿度",value:"—"},{label:"风力",value:"—"},{label:"空气质量",value:"—"}]:weather?.metrics||[]).map(metric=><div className="ij-weather-metric" key={metric.label}><span>{t(metric.label)}</span><strong>{metric.value}</strong></div>)}</div>
    {weather?.reportTime&&<small className="ij-weather-update">{t("更新于")} {weather.reportTime}</small>}
    {!isPreview&&!simulated&&region&&<small className="ij-weather-update">{t(result?.source==="position"?"基于浏览器定位的地区天气":result?.source==="region"?"自选地区天气":"基于 IP 的粗略地区天气")}</small>}
   </div>
  </details>}
 </Card>
}