/** Device-local reading filter. No messages, credentials, profiles, or server actions are stored. */
export const MAX_CHAT_BLOCKS=200;
export const CHAT_BLOCK_EVENT="eysnter-chat-local-block-change";
export const CHAT_BLOCK_PREFIX="eysnter-chat-local-block-v1:";
export type BlockTarget={id:number;nickname:string;public_id?:string};
export type BlockedMember={id:number;nickname:string;public_id?:string};
export type BlockScope=string|null;
export type BlockResult={ok:true;items:BlockedMember[]}|{ok:false;reason:"anonymous"|"self"|"invalid"|"limit"};
type BlockStore=Pick<Storage,"getItem"|"setItem"|"removeItem">;
const VALID_ID=(id:unknown):id is number=>typeof id==="number"&&Number.isSafeInteger(id)&&id>0;
const publicId=(v:unknown)=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)?v.toLowerCase():undefined;
export function blockScope(owner:Pick<BlockTarget,"id"|"public_id">|null|undefined):BlockScope{
 if(!owner||!VALID_ID(owner.id))return null;
 const stable=publicId(owner.public_id);return stable?`u:${stable}`:`i:${owner.id}`;
}
export const blockStorageKey=(scope:BlockScope):string|null=>scope===null?null:CHAT_BLOCK_PREFIX+scope;
export function browserBlockStore():BlockStore|null{try{return typeof window==="undefined"?null:window.localStorage}catch{return null}}
const normalizeEntry=(v:unknown):BlockedMember|null=>{
 if(!v||typeof v!=="object")return null;
 const x=v as Partial<BlockedMember>;
 if(!VALID_ID(x.id))return null;
 const pname=typeof x.nickname==="string"?x.nickname.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,"").trim():"";
 const nickname=[...pname].slice(0,40).join("")||"茶友 #"+x.id,stable=publicId(x.public_id);
 return {id:x.id,nickname,...stable?{public_id:stable}:{}};
};
function normalizedList(v:unknown):BlockedMember[]{
 if(!Array.isArray(v))return [];
 const items:BlockedMember[]=[],ids=new Set<number>();
 for(const raw of v){const entry=normalizeEntry(raw);if(entry&&!ids.has(entry.id)){ids.add(entry.id);items.push(entry);if(items.length===MAX_CHAT_BLOCKS)break}}
 return items;
}
export function readBlocks(scope:BlockScope,store:BlockStore|null=browserBlockStore()):BlockedMember[]{
 const key=blockStorageKey(scope);if(!key||!store)return [];
 try{const raw=store.getItem(key);if(!raw||raw.length>100_000)return [];return normalizedList(JSON.parse(raw))}catch{return []}
}
export function writeBlocks(scope:BlockScope,items:BlockedMember[],store:BlockStore|null=browserBlockStore()):boolean{
 const key=blockStorageKey(scope);if(!key||!store)return false;
 try{const list=normalizedList(items);if(list.length)store.setItem(key,JSON.stringify(list));else store.removeItem(key);return true}catch{return false}
}
function sameIdentity(a:Pick<BlockTarget,"id"|"public_id">,b:Pick<BlockTarget,"id"|"public_id">){
 const stableA=publicId(a.public_id),stableB=publicId(b.public_id);
 if(stableA&&stableB)return stableA===stableB;
 return a.id===b.id;
}
export function isBlockedIdentity(items:BlockedMember[],target:Pick<BlockTarget,"id"|"public_id">):boolean{return VALID_ID(target.id)&&items.some(x=>sameIdentity(x,target))}
export function changeBlock(items:BlockedMember[],owner:Pick<BlockTarget,"id"|"public_id">|null|undefined,target:BlockTarget,blocked:boolean):BlockResult{
 if(!owner||blockScope(owner)===null)return {ok:false,reason:"anonymous"};const entry=normalizeEntry(target);if(!entry)return {ok:false,reason:"invalid"};
 if(owner.id===entry.id||sameIdentity(owner,entry))return {ok:false,reason:"self"};const list=normalizedList(items),already=isBlockedIdentity(list,entry);
 if(!blocked)return {ok:true,items:list.filter(x=>!sameIdentity(x,entry))};
 if(already)return {ok:true,items:list};
 // A restored database may reuse a numeric ID with a different public UUID. Never mute the replacement accidentally.
 const current=list.filter(x=>x.id!==entry.id);if(current.length>=MAX_CHAT_BLOCKS)return {ok:false,reason:"limit"};
 return {ok:true,items:[...current,entry]};
}