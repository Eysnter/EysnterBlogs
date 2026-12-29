import type {VisitAnalyticsDays,VisitSettings,VisitSummary} from "./visitAnalyticsData";
export function demoVisitSummary(days:VisitAnalyticsDays,settings:VisitSettings,now=new Date()):VisitSummary{
 const trend=Array.from({length:days},(_,i)=>{
  const date=new Date(now.getTime()+8*3600000-(days-i-1)*86400000).toISOString().slice(0,10);
  const pageviews=Math.max(25,Math.round(74+29*Math.sin(i*.56)+15*Math.cos(i*.19)+(i*17)%23+(i%7===5?36:0)));
  return {date,pageviews,visitors:Math.round(pageviews*.43),sessions:Math.round(pageviews*.58)};
 });
 const sum=(key:"pageviews"|"visitors"|"sessions")=>trend.reduce((a,b)=>a+b[key],0);
 const rank=(names:string[],counts:number[])=>names.map((name,i)=>({name,count:counts[i]}));
 return {...settings,enabled:true,days,timezone:"Asia/Shanghai",pageviews:sum("pageviews"),visitors:sum("visitors"),sessions:sum("sessions"),averageDuration:112,online:6,bounceRate:35.6,completedSessions:Math.floor(sum("sessions")*.9),trend,
 pages:rank(["/","/archive/","/friends/","/music/"],[468,164,118,92]),sources:rank(["直接访问","GitHub","Google","Bilibili"],[268,134,96,58]),devices:rank(["desktop","mobile","tablet"],[264,132,28]),browsers:rank(["Chrome","Edge","Safari","Firefox"],[186,84,68,32]),countries:rank(["中国","日本","美国"],[278,49,31]),provinces:rank(["广东","湖北","北京","浙江","江苏"],[124,94,88,76,64]),geoAvailable:true,
 entries:rank(["/","/archive/","/friends/"],[312,98,72]),exits:rank(["/archive/","/music/","/"],[130,92,65]),pathTransitions:[{from:"/",to:"/archive/",count:87},{from:"/",to:"/friends/",count:68},{from:"/archive/",to:"/",count:39}],
 articles:[{id:1,path:"#",title:"模拟 · 海岛手账排版",pageviews:98,visitors:44},{id:2,path:"#",title:"模拟 · 前端组件实践",pageviews:77,visitors:33}]};
}
