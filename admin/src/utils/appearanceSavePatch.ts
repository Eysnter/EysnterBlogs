type Obj=Record<string,unknown>;
const object=(value:unknown):value is Obj=>!!value&&typeof value==='object'&&!Array.isArray(value);
const own=(value:Obj,key:string)=>Object.hasOwn(value,key);
const safe=(key:string)=>!['__proto__','constructor','prototype'].includes(key);
function equal(a:unknown,b:unknown):boolean{
 if(Object.is(a,b))return true;
 if(Array.isArray(a)&&Array.isArray(b))return a.length===b.length&&a.every((x,i)=>equal(x,b[i]));
 if(object(a)&&object(b))return Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>own(b,k)&&equal(a[k],b[k]));
 return false;
}
function identity(row:unknown):string|null{
 if(!object(row))return null;
 for(const key of ['id','type','key']){
  if(typeof row[key]==='string'&&row[key])return key+':'+row[key];
 }
 return null;
}
function keyed(rows:unknown[]):Map<string,unknown>|null{
 const map=new Map<string,unknown>();
 for(const row of rows){const key=identity(row);if(!key||map.has(key))return null;map.set(key,row)}
 return map;
}
function mergeChanged(raw:unknown,before:unknown,after:unknown):unknown{
 if(equal(before,after))return raw;
 if(object(before)&&object(after)){
   const result:Obj=object(raw)?{...raw}:{};
   for(const key of new Set([...Object.keys(before),...Object.keys(after)])){
     if(!safe(key)||equal(before[key],after[key]))continue;
     if(!own(after,key)||after[key]===undefined)delete result[key];
     else result[key]=mergeChanged(result[key],before[key],after[key]);
   }
   return result;
 }
 if(Array.isArray(raw)&&Array.isArray(before)&&Array.isArray(after)){
   const old=keyed(before),current=keyed(raw),next=keyed(after);
   if(old&&current&&next){
     const result=after.map(row=>{const k=identity(row)!;return old.has(k)&&current.has(k)?mergeChanged(current.get(k),old.get(k),row):row});
     // Preserve legacy rows the editor did not display; explicitly removed
     // visible rows are not restored.
     raw.forEach(row=>{const k=identity(row)!;if(!old.has(k)&&!next.has(k))result.push(row)});
     return result;
   }
 }
 return after;
}
/** Diff the user's draft against its normalized baseline, then merge edits
 * onto the exact server JSON. Unchanged defaults or unknown keys are never
 * serialized back just because the display normalizer loaded them. */
export function buildAppearancePatch(raw:unknown,before:unknown,after:unknown,keys:readonly string[]):Obj{
 const current:Obj=object(raw)?raw:{},old:Obj=object(before)?before:{},next:Obj=object(after)?after:{};
 const patch:Obj={};
 for(const key of keys){
  if(!safe(key)||['admin','adminUi','version'].includes(key)||equal(old[key],next[key])||!own(next,key))continue;
  patch[key]=mergeChanged(current[key],old[key],next[key]);
 }
 return patch;
}
