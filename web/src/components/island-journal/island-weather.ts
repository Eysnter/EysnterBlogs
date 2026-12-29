import { localizeWeatherLocation,localizedCondition,localizedWind,localizedClock } from "./weather-localization.ts";
export type WeatherMetric={label:string;value:string};
export type WeatherForecast={date:string;condition:string;high:string;low:string;rain:string;sunrise:string;sunset:string};
export type IslandWeather={location:string;temperature:string;condition:string;metrics:WeatherMetric[];forecast:WeatherForecast[];reportTime:string};
const asRecord=(value:unknown):Record<string,unknown>=>typeof value==='object'&&value!==null&&!Array.isArray(value)?value as Record<string,unknown>:{};
const array=(value:unknown):unknown[]=>Array.isArray(value)?value:[];
const text=(value:unknown)=>typeof value==='string'?value.trim().slice(0,120):typeof value==='number'&&Number.isFinite(value)?String(value):'';
const place=(value:unknown)=>{const s=text(value);return !s||/^(?:--|—|未知|未定位|本地|unknown|local|n\/a|null|undefined)$/i.test(s)?'':s};
const first=(value:unknown)=>text(asRecord(array(value)[0]).value);
const unit=(value:unknown,suffix='')=>{const raw=text(value);return /^-?\d+(?:\.\d+)?$/.test(raw)&&Number.isFinite(Number(raw))?raw+suffix:''};
const distinct=(parts:string[])=>[...new Set(parts.filter(Boolean))].join(' · ');
const reading=(items:[string,string][]):WeatherMetric[]=>items.flatMap(([label,value])=>value?[{label,value}]:[]);
function forecast(value:unknown):WeatherForecast[]{
 return array(value).slice(0,3).map(row=>{const d=asRecord(row);return {date:text(d.date),condition:localizedCondition(text(d.weather_day||d.day_weather||d.weather)),high:unit(d.temp_max,'°C'),low:unit(d.temp_min,'°C'),rain:unit(d.pop,'%'),sunrise:localizedClock(text(d.sunrise)),sunset:localizedClock(text(d.sunset))}}).filter(day=>day.date&&(day.high||day.low||day.condition||day.rain));
}
export function normalizeWeather(raw:unknown):IslandWeather|null{
 const root=asRecord(raw),d=Object.keys(asRecord(root.data)).length?asRecord(root.data):root;
 const city=place(d.city),district=place(d.district);if(!city)return null;
 const days=forecast(d.forecast),today=days[0],aqi=unit(d.aqi),poll=asRecord(d.air_pollutants);
 const metrics=reading([['体感温度',unit(d.feels_like,'°C')],['湿度',unit(d.humidity,'%')],['风力',[localizedWind(text(d.wind_direction)),text(d.wind_power)].filter(Boolean).join(' ')],['能见度',unit(d.visibility,' km')],['气压',unit(d.pressure,' hPa')],['空气质量',aqi?distinct([aqi,text(d.aqi_category)]):''],['云量',unit(d.cloud,'%')],['紫外线',unit(d.uv)],['降水量',unit(d.precipitation,' mm')],['降水概率',today?.rain||''],['日出',today?.sunrise||''],['日落',today?.sunset||''],['PM2.5',unit(poll.pm25)],['PM10',unit(poll.pm10)],['O₃',unit(poll.o3)],['NO₂',unit(poll.no2)],['SO₂',unit(poll.so2)],['CO',unit(poll.co)]]);
 return {location:distinct([city,district]),temperature:unit(d.temperature,'°C'),condition:localizedCondition(text(d.weather)),metrics,forecast:days,reportTime:text(d.report_time)};
}
export function normalizeWttrWeather(raw:unknown):IslandWeather|null{
 const d=asRecord(raw),area=asRecord(array(d.nearest_area)[0]),city=place(first(area.areaName));
 if(!city)return null;
 const c=asRecord(array(d.current_condition)[0]);
 const days=array(d.weather).slice(0,3).map(row=>{const x=asRecord(row),hours=array(x.hourly).map(asRecord),noon=hours.find(h=>text(h.time)==='1200')||hours[0]||{},astronomy=asRecord(array(x.astronomy)[0]);return {date:text(x.date),condition:localizedCondition(first(noon.weatherDesc),text(noon.weatherCode),first(noon.lang_zh)||first(noon.lang_xx)),high:unit(x.maxtempC,'°C'),low:unit(x.mintempC,'°C'),rain:unit(noon.chanceofrain,'%'),sunrise:localizedClock(text(astronomy.sunrise)),sunset:localizedClock(text(astronomy.sunset))}}).filter(x=>x.date&&(x.high||x.low||x.condition));
 const today=days[0],speed=unit(c.windspeedKmph,' km/h');
 const metrics=reading([['体感温度',unit(c.FeelsLikeC,'°C')],['湿度',unit(c.humidity,'%')],['风力',[localizedWind(text(c.winddir16Point)),speed].filter(Boolean).join(' ')],['能见度',unit(c.visibility,' km')],['气压',unit(c.pressure,' hPa')],['云量',unit(c.cloudcover,'%')],['紫外线',unit(c.uvIndex)],['降水量',unit(c.precipMM,' mm')],['日出',today?.sunrise||''],['日落',today?.sunset||'']]);
 return {location:localizeWeatherLocation(city,place(first(area.region)),place(first(area.country))),temperature:unit(c.temp_C,'°C'),condition:localizedCondition(first(c.weatherDesc),text(c.weatherCode),first(c.lang_zh)||first(c.lang_xx)),metrics,forecast:days,reportTime:text(c.localObsDateTime)};
}
type FetchLike=(url:string,init:RequestInit)=>Promise<Pick<Response,'ok'|'json'>>;
async function requestWeather(io:FetchLike,url:string){
 const c=new AbortController(),timer=setTimeout(()=>c.abort(),3500);
 try{const r=await io(url,{signal:c.signal,credentials:'omit',referrerPolicy:'no-referrer'});return r.ok?await r.json():null}catch{return null}finally{clearTimeout(timer)}
}
/** Weather uses a city label or an approximate (0.1° grid) browser position. No coordinates are persisted. */
export type WeatherLocationMode='current'|'region';
export type WeatherLocationOptions={mode:WeatherLocationMode;region?:string;requestLocation?:boolean};
export type WeatherPosition={latitude:number;longitude:number};
export type WeatherLocationReason='permission'|'denied'|'unsupported'|'unavailable'|'timeout'|'network'|'empty-region';
export type WeatherLocationResult={weather:IslandWeather|null;source:'position'|'region'|'ip'|'none';reason:WeatherLocationReason|null};
type GeoResult={position:WeatherPosition|null;reason:WeatherLocationReason|null};
type GeoLocator=(request:boolean)=>Promise<GeoResult>;
export function weatherRegion(value:unknown):string {
 const cleaned=typeof value==='string'?value.trim().replace(/\s+/g,' ').slice(0,60):'';
 return /\p{L}/u.test(cleaned)&&/^[\p{L}\p{M}0-9 ,，·'’-]+$/u.test(cleaned)?cleaned:'';
}
export function coarseWeatherPosition(position:WeatherPosition):WeatherPosition|null {
 const {latitude,longitude}=position;if(!Number.isFinite(latitude)||!Number.isFinite(longitude)||Math.abs(latitude)>90||Math.abs(longitude)>180)return null;
 return {latitude:Math.round(latitude*10)/10,longitude:Math.round(longitude*10)/10};
}
export async function browserWeatherPosition(request:boolean):Promise<GeoResult> {
 if(typeof navigator==='undefined'||!globalThis.isSecureContext||!navigator.geolocation)return {position:null,reason:'unsupported'};
 if(!request){
  try {const permission=await navigator.permissions.query({name:'geolocation'});if(permission.state!=='granted')return {position:null,reason:permission.state==='denied'?'denied':'permission'}} catch{return {position:null,reason:'permission'}}
 }
 return new Promise(resolve=>{
  try{navigator.geolocation.getCurrentPosition(value=>{const position=coarseWeatherPosition(value.coords);resolve(position?{position,reason:null}:{position:null,reason:'unavailable'})},error=>resolve({position:null,reason:error.code===1?'denied':error.code===3?'timeout':'unavailable'}),{enableHighAccuracy:false,maximumAge:300000,timeout:6000})}catch{resolve({position:null,reason:'unavailable'})}
 });
}
const hasReading=(data:IslandWeather|null):data is IslandWeather=>!!data&&!!(data.temperature||data.condition||data.forecast.length);
/** Existing public sources. City requests never fall back to unqualified IP weather. */
export async function loadIslandWeather(io:FetchLike=fetch,region?:string):Promise<IslandWeather|null>{
 const city=weatherRegion(region);if(region!==undefined&&!city)return null;
 const params=new URLSearchParams({extended:'true',forecast:'true'});if(city)params.set('city',city);
 const primary=normalizeWeather(await requestWeather(io,'https://uapis.cn/api/v1/misc/weather?'+params.toString()));
 if(hasReading(primary))return primary;
 const fallback=normalizeWttrWeather(await requestWeather(io,'https://wttr.in/'+(city?encodeURIComponent(city):'')+'?format=j1&lang=zh'));
 return hasReading(fallback)?fallback:null;
}
export async function resolveIslandWeather(options:WeatherLocationOptions,io:FetchLike=fetch,locate:GeoLocator=browserWeatherPosition):Promise<WeatherLocationResult>{
 if(options.mode==='region'){
  const region=weatherRegion(options.region);if(!region)return {weather:null,source:'none',reason:'empty-region'};
  const result=await loadIslandWeather(io,region);return result?{weather:result,source:'region',reason:null}:{weather:null,source:'none',reason:'network'};
 }
 let geo:GeoResult;try{geo=await locate(options.requestLocation===true)}catch{geo={position:null,reason:'unavailable'}};
 const coarse=geo.position?coarseWeatherPosition(geo.position):null;
 if(coarse){
  const path=encodeURIComponent(coarse.latitude.toFixed(1)+','+coarse.longitude.toFixed(1));
  const local=normalizeWttrWeather(await requestWeather(io,'https://wttr.in/'+path+'?format=j1&lang=zh'));
  if(hasReading(local))return {weather:local,source:'position',reason:null};
 }
 const estimate=await loadIslandWeather(io);const reason=coarse?'network':geo.reason||'unavailable';
 return estimate?{weather:estimate,source:'ip',reason}:{weather:null,source:'none',reason:reason==='permission'||reason==='denied'||reason==='unsupported'||reason==='timeout'||reason==='unavailable'?reason:'network'};
}
const caches=new Map<string,{result:WeatherLocationResult;time:number}>(),pending=new Map<string,Promise<WeatherLocationResult>>();
export function sharedIslandWeather(options:WeatherLocationOptions,force=false):Promise<WeatherLocationResult>{
 const key=options.mode==='region'?'region:'+weatherRegion(options.region):'current';
 const cached=caches.get(key);if(!force&&!options.requestLocation&&cached&&Date.now()-cached.time<20*60*1000)return Promise.resolve(cached.result);
 const pendingKey=key+(options.requestLocation?':request':'');const existing=pending.get(pendingKey);if(existing)return existing;
 const run=resolveIslandWeather(options).then(result=>{if(result.weather){if(caches.size>=24)caches.clear();caches.set(key,{result,time:Date.now()})}return result}).finally(()=>pending.delete(pendingKey));pending.set(pendingKey,run);return run;
}
