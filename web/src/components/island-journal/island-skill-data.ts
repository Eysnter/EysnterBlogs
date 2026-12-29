export interface IslandSkillRow {id:number;name:string;category:string;description?:string;level?:string;learning_days?:number;project_ids?:number[];created_at?:string;updated_at?:string;}
export const SKILL_LEVELS=[{id:"beginner",label:"入门"},{id:"junior",label:"初级"},{id:"intermediate",label:"中级"},{id:"advanced",label:"高级"}] as const;
export type SkillLevel=typeof SKILL_LEVELS[number]["id"];
export type SkillSort="name"|"learning"|"updated";
export const SKILL_CATEGORIES=["后端开发","前端开发","数据库","开发工具","其他技能"];
const COLOR=["#6689a9","#8ba88b","#bc905e","#9788ab","#719ca6"];
export const skillCategory=(skill:IslandSkillRow)=>skill.category?.trim()||"未分类";
export const skillCategoryColor=(category:string)=>COLOR[Math.max(0,SKILL_CATEGORIES.indexOf(category))%COLOR.length];
export function skillLevel(level:unknown):SkillLevel|"unknown"{const id=String(level??"").trim().toLowerCase();return ({beginner:"beginner",junior:"junior",intermediate:"intermediate",advanced:"advanced",senior:"advanced","入门":"beginner","初级":"junior","中级":"intermediate","高级":"advanced"} as Record<string,SkillLevel>)[id]||"unknown";}
export const skillLevelLabel=(level:unknown)=>SKILL_LEVELS.find(x=>x.id===skillLevel(level))?.label||"未记录";
export const skillDays=(skill:IslandSkillRow)=>typeof skill.learning_days==="number"&&Number.isFinite(skill.learning_days)&&skill.learning_days>=0?Math.floor(skill.learning_days):null;
export const skillProjectIds=(skill:IslandSkillRow)=>[...new Set((skill.project_ids||[]).filter(id=>Number.isSafeInteger(id)&&id>0))];
const time=(value?:string)=>{const d=Date.parse(value||"");return Number.isFinite(d)?d:-Infinity;};
export const skillDate=(value?:string)=>time(value)===-Infinity?"":value!.slice(0,10);
const compareName=(a:IslandSkillRow,b:IslandSkillRow)=>a.name.localeCompare(b.name,"zh-CN",{numeric:true,sensitivity:"base"})||a.id-b.id;
export function skillGroups(skills:readonly IslandSkillRow[]){const map=new Map<string,IslandSkillRow[]>();for(const s of skills){const c=skillCategory(s);if(!map.has(c))map.set(c,[]);map.get(c)!.push(s);}const order=(a:string)=>{const i=SKILL_CATEGORIES.indexOf(a);return i<0?99:i;};return [...map].sort(([a],[b])=>order(a)-order(b)||a.localeCompare(b,"zh-CN")).map(([name,items])=>({name,items,count:items.length}));}
export function filterSkills(skills:readonly IslandSkillRow[],category:string,level:string,query:string,sort:SkillSort){const q=query.trim().toLocaleLowerCase();return skills.filter(s=>(category==="all"||skillCategory(s)===category)&&(level==="all"||skillLevel(s.level)===level)&&(!q||[s.name,s.description||"",skillCategory(s)].some(v=>v.toLocaleLowerCase().includes(q)))).sort((a,b)=>{
 if(sort==="learning"){const diff=(skillDays(b)??-1)-(skillDays(a)??-1);if(diff)return diff;}
 if(sort==="updated"){const ta=time(a.updated_at),tb=time(b.updated_at);if(ta!==tb)return ta>tb?-1:1;}
 return compareName(a,b);
});}
export function skillSummary(rows:readonly IslandSkillRow[],projects:readonly {key?:string|number;id?:number;title?:string;name?:string;summary?:string;description?:string;repository?:string;url?:string}[]){
 const ids=new Set(rows.flatMap(skillProjectIds));const found=new Set<number>();
 const linked=projects.flatMap(p=>{const id=Number(p.key??p.id);if(!ids.has(id)||found.has(id))return [];found.add(id);return [{name:p.title||p.name||"未命名项目",desc:p.summary||p.description||"",url:p.repository||p.url||"/projects/"}];});
 const counts:{label:string;count:number;pct:number}[]=SKILL_LEVELS.map(l=>({label:l.label,count:rows.filter(r=>skillLevel(r.level)===l.id).length,pct:0}));
 const unknown=rows.filter(r=>skillLevel(r.level)==="unknown").length;if(unknown)counts.push({label:"未记录",count:unknown,pct:0});
 for(const l of counts)l.pct=rows.length?Math.round(l.count/rows.length*100):0;
 const knownDays=rows.filter(r=>skillDays(r)!==null),totalDays=knownDays.reduce((n,r)=>n+(skillDays(r)??0),0);
 return {total:rows.length,totalDays,avgYears:knownDays.length?(totalDays/knownDays.length/365).toFixed(1):"0.0",projectCount:ids.size,levels:counts,categories:skillGroups(rows).map(g=>({name:g.name,count:g.count})),topLearning:[...knownDays].filter(s=>(skillDays(s)??0)>0).sort((a,b)=>(skillDays(b)??0)-(skillDays(a)??0)||compareName(a,b)).slice(0,5).map(s=>({id:s.id,name:s.name,days:skillDays(s)!,level:skillLevelLabel(s.level)})),projects:linked.slice(0,4)};
}
export function skillCategoryHref(name:string){return "/skills/?"+new URLSearchParams({category:name})+"#skill-collection";}
