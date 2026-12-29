export interface RecoveryPage<T extends {id:number}>{items:T[];next_before:number|null;has_more:boolean}
export interface RecoveryOptions{anchor:number;before?:number|null;limit?:number;maxPages?:number;signal?:AbortSignal}
export async function recoverChatHistory<T extends {id:number}>(fetchPage:(before:number|null,limit:number,signal?:AbortSignal)=>Promise<RecoveryPage<T>>,options:RecoveryOptions){
 const limit=Math.max(1,Math.min(100,options.limit??100)),maxPages=Math.max(1,Math.min(32,options.maxPages??10)),anchor=options.anchor;
 let cursor=options.before??null,more=false;const collected=new Map<number,T>();
 for(let i=0;i<maxPages;i++){
  options.signal?.throwIfAborted();const page=await fetchPage(cursor,limit,options.signal);options.signal?.throwIfAborted();
  const items=page.items.filter(x=>Number.isSafeInteger(x.id)&&x.id>0&&(!cursor||x.id<cursor));for(const item of items)collected.set(item.id,item);
  if(page.has_more&&(!page.next_before||!Number.isSafeInteger(page.next_before)||(cursor!==null&&page.next_before>=cursor)||!items.length))throw new Error("Invalid chat history cursor");
  cursor=page.next_before;more=page.has_more;
  if(anchor<=0||!more||items.some(x=>x.id<=anchor))return {items:[...collected.values()].sort((a,b)=>a.id-b.id),complete:true,nextBefore:cursor,hasMore:more};
 }
 return {items:[...collected.values()].sort((a,b)=>a.id-b.id),complete:false,nextBefore:cursor,hasMore:more}
}

