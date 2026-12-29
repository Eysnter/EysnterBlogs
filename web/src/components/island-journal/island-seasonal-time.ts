import { LUNAR_MONTH_STARTS } from "./island-lunar-months";
const TERMS=["小寒","大寒","立春","雨水","惊蛰","春分","清明","谷雨","立夏","小满","芒种","夏至","小暑","大暑","立秋","处暑","白露","秋分","寒露","霜降","立冬","小雪","大雪","冬至"] as const;
// Hong Kong Observatory Gregorian–Lunar Calendar Conversion Tables, verified civil dates UTC+08.
// https://www.hko.gov.hk/en/gts/time/conversion.htm ; 2023–2028 calendar/pdf/files/{year}e.pdf.
// Two term dates per Gregorian month; outside this verified range never extrapolate.
const TERM_DAYS:Record<number,readonly number[]>={
 2023:[5,20,4,19,6,21,5,20,6,21,6,21,7,23,8,23,8,23,8,24,8,22,7,22],
 2024:[6,20,4,19,5,20,4,19,5,20,5,21,6,22,7,22,7,22,8,23,7,22,6,21],
 2025:[5,20,3,18,5,20,4,20,5,21,5,21,7,22,7,23,7,23,8,23,7,22,7,21],
 2026:[5,20,4,18,5,20,5,20,5,21,5,21,7,23,7,23,7,23,8,23,7,22,7,22],
 2027:[5,20,4,19,6,21,5,20,6,21,6,21,7,23,8,23,8,23,8,23,7,22,7,22],
 2028:[6,20,4,19,5,20,4,19,5,20,5,21,6,22,7,22,7,22,8,23,7,22,6,21],
};
const MONTHS=["","正月","二月","三月","四月","五月","六月","七月","八月","九月","十月","十一月","腊月"];
const DAYS=["","初一","初二","初三","初四","初五","初六","初七","初八","初九","初十","十一","十二","十三","十四","十五","十六","十七","十八","十九","二十","廿一","廿二","廿三","廿四","廿五","廿六","廿七","廿八","廿九","三十"];
const LUNAR_FESTIVALS:Record<string,string>={"1-1":"春节","1-15":"元宵","5-5":"端午","7-7":"七夕","8-15":"中秋","9-9":"重阳","12-8":"腊八"};
const DAY=86400000,CHINA_OFFSET=8*3600000;
let lunarFormat:Intl.DateTimeFormat|undefined;
export function getIslandObservance(year:number,month:number,day:number):{lunar:string;fullLunar?:string;term?:string;festival?:string}{
 if(!Number.isInteger(year)||!Number.isInteger(month)||!Number.isInteger(day)||year<1901||year>2100)return {lunar:""};
 const date=new Date(Date.UTC(year,month-1,day,4));if(date.getUTCFullYear()!==year||date.getUTCMonth()+1!==month||date.getUTCDate()!==day)return {lunar:""};
 const dates=TERM_DAYS[year],term=dates?.[2*(month-1)]===day?TERMS[2*(month-1)]:dates?.[2*(month-1)+1]===day?TERMS[2*(month-1)+1]:undefined;
 const known=LUNAR_MONTH_STARTS[year];
 if(known){
  const offset=(Date.UTC(year,month-1,day)-Date.UTC(year,0,1))/DAY,entry=[...known].reverse().find(x=>offset>=x[0]);
  if(entry){const [start,m,leap]=entry,d=offset-start+1,monthText=(leap?"闰":"")+MONTHS[m];if(DAYS[d])return {lunar:d===1?monthText:DAYS[d],fullLunar:monthText+DAYS[d],term,festival:leap?undefined:LUNAR_FESTIVALS[m+"-"+d]}}
 }
 try {
  lunarFormat??=new Intl.DateTimeFormat("en-u-ca-chinese",{timeZone:"Asia/Shanghai",month:"numeric",day:"numeric"});
  if(lunarFormat.resolvedOptions().calendar!=="chinese")return {lunar:"",term};
  const parts=lunarFormat.formatToParts(date),rawMonth=parts.find(x=>x.type==="month")?.value||"",m=Number.parseInt(rawMonth,10),d=Number(parts.find(x=>x.type==="day")?.value);
  if(!MONTHS[m]||!DAYS[d])return {lunar:"",term};
  const leap=rawMonth.includes("bis")||rawMonth.includes("leap"),monthText=(leap?"闰":"")+MONTHS[m],fullLunar=monthText+DAYS[d];
  return {lunar:d===1?monthText:DAYS[d],fullLunar,term,festival:leap?undefined:LUNAR_FESTIVALS[m+"-"+d]};
 }catch{return {lunar:"",term}}
}
export function islandTimeProgress(date:Date){
 const ts=date.getTime();if(!Number.isFinite(ts))return null;
 const civil=new Date(ts+CHINA_OFFSET),y=civil.getUTCFullYear(),m=civil.getUTCMonth(),d=civil.getUTCDate(),start=Date.UTC(y,m,d),dow=(civil.getUTCDay()+6)%7,ms=civil.getTime();
 const pct=(start:number,end:number)=>Math.min(100,Math.max(0,(ms-start)/(end-start)*100));
 return {day:pct(start,start+DAY),week:pct(start-dow*DAY,start+(7-dow)*DAY),month:pct(Date.UTC(y,m,1),Date.UTC(y,m+1,1)),year:pct(Date.UTC(y,0,1),Date.UTC(y+1,0,1)),yearNumber:y};
}
export function dailyQuoteIndex(date:Date,count:number):number{
 if(!Number.isSafeInteger(count)||count<1||!Number.isFinite(date.getTime()))return 0;
 const n=Math.floor((date.getTime()+CHINA_OFFSET)/DAY);return ((n%count)+count)%count;
}
export type IslandSeason="spring"|"summer"|"autumn"|"winter";
export function seasonalPostcard(date:Date){
 if(!Number.isFinite(date.getTime()))return null;
 const civil=new Date(date.getTime()+CHINA_OFFSET),m=civil.getUTCMonth()+1,d=civil.getUTCDate();
 const season:IslandSeason=m>=3&&m<=5?"spring":m>=6&&m<=8?"summer":m>=9&&m<=11?"autumn":"winter";
 const obs=getIslandObservance(civil.getUTCFullYear(),m,d);
 return {season,term:obs.term,month:m,day:d};
}
