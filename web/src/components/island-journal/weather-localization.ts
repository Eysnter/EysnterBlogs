import { CN_PLACES } from "./weather-cn-places.ts";
const key=(s:string)=>s.normalize("NFKD").toLowerCase().replace(/[\p{M}\s_'’.-]/gu,"");
type Place=readonly [string,string,string,string];
const byCode=new Map<string,Place>(CN_PLACES.map(p=>[p[0],p]));
const suffixes:Record<string,string>={"省":"sheng","市":"shi","区":"qu","县":"xian","旗":"qi","自治县":"zizhixian","自治旗":"zizhiqi","自治区":"zizhiqu","特别行政区":"tebiexingzhengqu","地区":"diqu","盟":"meng"};
function aliases(p:Place){const [,py,name,full]=p;return [key(py),key(name),key(full),key(py)+(suffixes[full.slice(name.length)]||"")];}
const provinces=CN_PLACES.filter(p=>p[0].length===2);
const countryNames:Record<string,string>={"china":"中国","japan":"日本","southkorea":"韩国","unitedstates":"美国","unitedkingdom":"英国","canada":"加拿大","australia":"澳大利亚","singapore":"新加坡","germany":"德国","france":"法国"};
function findPlace(value:string, candidates:readonly Place[]){const k=key(value);if(!k)return undefined;const matches=candidates.filter(p=>aliases(p).includes(k));const unique=[...new Map(matches.map(p=>[p[0].length===4&&p[3]===(byCode.get(p[0].slice(0,2))?.[3])?p[0].slice(0,2):p[0],p])).values()];return unique.length===1?unique[0]:undefined;}
export function localizeWeatherLocation(city:string,region:string,country:string):string{
 const k=key(country);const nation=Object.hasOwn(countryNames,k)?countryNames[k]:country;
 const province=findPlace(region,provinces);
 if((!country||nation==="中国")&&(province||nation==="中国")){
  const entries=CN_PLACES.filter(p=>p[0].length>2&&(!province||p[0].startsWith(province[0])));
  const match=findPlace(city,entries)||findPlace(city,provinces);
  if(match){const parent=match[0].length===6?byCode.get(match[0].slice(0,4)):undefined;return [...new Set([parent?.[3],match[3]].filter(Boolean))].join(" · ");}
  return [...new Set([city,province?.[3]||region].filter(Boolean))].join(" · ");
 }
 return [...new Set([city,region,nation].filter(Boolean))].join(" · ");
}
const conditions:Record<string,string>={"sunny":"晴","clear":"晴","mostly sunny":"大部晴朗","partly cloudy":"晴间多云","cloudy":"多云","overcast":"阴","mist":"轻雾","fog":"雾","freezing fog":"冻雾","smoky haze":"烟霾","haze":"霾","smoke":"烟雾","dust":"浮尘","sandstorm":"沙尘暴","patchy rain possible":"局部可能有雨","patchy rain nearby":"附近有零星雨","patchy snow possible":"局部可能有雪","patchy sleet possible":"局部可能有雨夹雪","patchy freezing drizzle possible":"局部可能有冻雨","thundery outbreaks possible":"可能有雷雨","blowing snow":"吹雪","blizzard":"暴风雪","patchy light drizzle":"零星毛毛雨","light drizzle":"毛毛雨","freezing drizzle":"冻雨","heavy freezing drizzle":"强冻雨","patchy light rain":"零星小雨","light rain":"小雨","moderate rain at times":"间歇中雨","moderate rain":"中雨","heavy rain at times":"间歇大雨","heavy rain":"大雨","light freezing rain":"小冻雨","moderate or heavy freezing rain":"中到大冻雨","light sleet":"小雨夹雪","moderate or heavy sleet":"中到大雨夹雪","patchy light snow":"零星小雪","light snow":"小雪","patchy moderate snow":"零星中雪","moderate snow":"中雪","patchy heavy snow":"零星大雪","heavy snow":"大雪","ice pellets":"冰粒","light rain shower":"小阵雨","moderate or heavy rain shower":"中到大阵雨","torrential rain shower":"强阵雨","light sleet showers":"小阵雨夹雪","moderate or heavy sleet showers":"中到大阵雨夹雪","light snow showers":"小阵雪","moderate or heavy snow showers":"中到大阵雪","light showers of ice pellets":"小冰粒阵雨","moderate or heavy showers of ice pellets":"中到大冰粒阵雨","patchy light rain with thunder":"局部雷阵雨","moderate or heavy rain with thunder":"中到大雷阵雨","patchy light snow with thunder":"局部雷阵雪","moderate or heavy snow with thunder":"中到大雷阵雪","rain":"雨","rainy":"雨","snow":"雪","snowy":"雪","thunderstorm":"雷暴","showers":"阵雨","drizzle":"毛毛雨","windy":"有风"};
const codes:Record<string,string>={"113":"晴","116":"晴间多云","119":"多云","122":"阴","143":"轻雾","176":"局部可能有雨","179":"局部可能有雪","182":"局部可能有雨夹雪","185":"局部可能有冻雨","200":"可能有雷雨","227":"吹雪","230":"暴风雪","248":"雾","260":"冻雾","263":"零星毛毛雨","266":"毛毛雨","281":"冻雨","284":"强冻雨","293":"零星小雨","296":"小雨","299":"间歇中雨","302":"中雨","305":"间歇大雨","308":"大雨","311":"小冻雨","314":"中到大冻雨","317":"小雨夹雪","320":"中到大雨夹雪","323":"零星小雪","326":"小雪","329":"零星中雪","332":"中雪","335":"零星大雪","338":"大雪","350":"冰粒","353":"小阵雨","356":"中到大阵雨","359":"强阵雨","362":"小阵雨夹雪","365":"中到大阵雨夹雪","368":"小阵雪","371":"中到大阵雪","374":"小冰粒阵雨","377":"中到大冰粒阵雨","386":"局部雷阵雨","389":"中到大雷阵雨","392":"局部雷阵雪","395":"中到大雷阵雪"};
export function localizedCondition(value:string,code="",localized=""){if(/\p{Script=Han}/u.test(localized))return localized;if(/\p{Script=Han}/u.test(value))return value;const k=value.trim().toLowerCase();return (Object.hasOwn(conditions,k)?conditions[k]:"")||(Object.hasOwn(codes,code)?codes[code]:"")||value;}
const directions:Record<string,string>={N:"北",NNE:"北东北",NE:"东北",ENE:"东东北",E:"东",ESE:"东东南",SE:"东南",SSE:"南东南",S:"南",SSW:"南西南",SW:"西南",WSW:"西西南",W:"西",WNW:"西西北",NW:"西北",NNW:"北西北",CALM:"静风",VRB:"风向不定"};
export function localizedWind(value:string){const k=value.toUpperCase();return Object.hasOwn(directions,k)?directions[k]:value;}
export function localizedClock(value:string){const m=/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i.exec(value);if(!m)return value;const hour=Number(m[1]);if(hour<1||hour>12||Number(m[2])>59)return value;return String(hour%12+(m[3].toUpperCase()==="PM"?12:0)).padStart(2,"0")+":"+m[2];}
