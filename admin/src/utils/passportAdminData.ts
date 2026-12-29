export type IdentityKind='guest'|'email_verified'|'resident'|'owner';
export type GrantRole='chat_moderator'|'comment_moderator'|'content_editor';
export type Grant={role:GrantRole;scope:string};
export type IdentityRow={id:number;public_id:string;nickname:string;source:string;kind:IdentityKind;active:boolean;verified_badge:boolean;grants:Grant[];capabilities:string[];revision:number};
export type RoleChoice={role:GrantRole;enabled:boolean;scope_kind:string;capabilities:string[];reason:string};
export type RoomChoice={id:number;title:string};
export type AuthorizationSnapshot={verified_badge:boolean;grants:Grant[]};
export type AuditRow={id:number;actor_admin_id:number;before:AuthorizationSnapshot;after:AuthorizationSnapshot;reason:string;created_at:string};
export type IdentityDetail=IdentityRow&{audits:AuditRow[]};
export type DirectoryPage={items:IdentityRow[];total:number;page:number;size:number;available_roles:RoleChoice[];rooms:RoomChoice[]};
export type AuthorizationPatch=AuthorizationSnapshot&{revision:number;reason:string};

const kinds:IdentityKind[]=['guest','email_verified','resident','owner'];
const roles:GrantRole[]=['chat_moderator','comment_moderator','content_editor'];
const obj=(x:unknown):Record<string,unknown>=>{if(!x||typeof x!=='object'||Array.isArray(x))throw new Error('身份数据格式异常');return x as Record<string,unknown>};
const array=(x:unknown,max:number):unknown[]=>{if(!Array.isArray(x)||x.length>max)throw new Error('身份数据格式异常');return x};
const num=(x:unknown,min=0):number=>{if(typeof x!=='number'||!Number.isSafeInteger(x)||x<min)throw new Error('身份数据格式异常');return x};
const flag=(x:unknown):boolean=>{if(typeof x!=='boolean')throw new Error('身份数据格式异常');return x};
const str=(x:unknown,max=180):string=>{if(typeof x!=='string'||x.length>max)throw new Error('身份数据格式异常');return x};
/** Deliberately project only safe fields; text labels are never interpreted as HTML. */
export const safePublicText=(x:unknown,max=180)=>typeof x==='string'?x.slice(0,Math.max(max*3,500)).replace(/[\u0000-\u001f\u007f]/g,' ').replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi,'[隐藏邮箱]').replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g,'[隐藏地址]').replace(/(?:^|[\s(])(?:[a-f0-9]{1,4}:){2,}[a-f0-9:]+/gi,' [隐藏地址]').slice(0,max).trim():'';
const role=(x:unknown):GrantRole=>{if(!roles.includes(x as GrantRole))throw new Error('未知授权类型，请刷新后重试');return x as GrantRole};
const capability=(x:unknown)=>{const s=str(x,80);if(!/^[a-z][a-z0-9_.:-]{0,79}$/.test(s))throw new Error('身份数据格式异常');return s};
const capabilities=(x:unknown)=>array(x,100).map(capability);
const safeGrant=(raw:unknown):Grant=>{const x=obj(raw),r=role(x.role),scope=str(x.scope,80);if(!/^[a-z][a-z0-9_-]*(?::[a-zA-Z0-9_-]+)?$/.test(scope))throw new Error('授权范围格式异常');return {role:r,scope}};
const parseGrants=(raw:unknown)=>array(raw,20).map(safeGrant);
const safeSnapshot=(raw:unknown):AuthorizationSnapshot=>{const x=obj(raw);return {verified_badge:flag(x.verified_badge),grants:parseGrants(x.grants)}};
function parseRow(raw:unknown):IdentityRow{
 const x=obj(raw),kind=x.kind as IdentityKind;if(!kinds.includes(kind))throw new Error('未知身份类型');
 const public_id=str(x.public_id,100);if(!/^[a-zA-Z0-9_-]{1,100}$/.test(public_id))throw new Error('公开身份编号格式异常');
 const source=typeof x.source==='string'&&['local','matrix','waline','email','oauth','guest'].includes(x.source)?x.source:'other';
 return {id:num(x.id,1),public_id,nickname:safePublicText(x.nickname,100)||'未命名岛民',source,kind,active:flag(x.active),verified_badge:flag(x.verified_badge),grants:parseGrants(x.grants),capabilities:capabilities(x.capabilities),revision:num(x.revision)};
}
function parseRole(raw:unknown):RoleChoice{const x=obj(raw);return {role:role(x.role),enabled:flag(x.enabled),scope_kind:str(x.scope_kind,32),capabilities:capabilities(x.capabilities),reason:safePublicText(x.reason,240)}}
function parseRoom(raw:unknown):RoomChoice{const x=obj(raw);return {id:num(x.id,1),title:safePublicText(x.title,100)||'未命名房间'}}
function parseAudit(raw:unknown):AuditRow{const x=obj(raw);const date=typeof x.created_at==='string'&&x.created_at.length<=50&&Number.isFinite(Date.parse(x.created_at))?x.created_at:'';return {id:num(x.id,1),actor_admin_id:num(x.actor_admin_id,1),before:safeSnapshot(x.before),after:safeSnapshot(x.after),reason:safePublicText(x.reason,240),created_at:date}}
export function parseDirectory(raw:unknown):DirectoryPage{const x=obj(raw);return {items:array(x.items,100).map(parseRow),total:num(x.total),page:num(x.page,1),size:num(x.size,1),available_roles:array(x.available_roles,12).map(parseRole),rooms:array(x.rooms,500).map(parseRoom)}}
export function parseDetail(raw:unknown):IdentityDetail {const x=obj(raw);return {...parseRow(x),audits:array(x.audits,100).map(parseAudit)}}
export const grantKey=(g:Grant)=>g.role+'|'+g.scope;
export const equalGrants=(a:Grant[],b:Grant[])=>a.map(grantKey).sort().join('\n')===b.map(grantKey).sort().join('\n');
export function buildAuthorization(entry:IdentityRow,verified_badge:boolean,grants:Grant[],reason:string,directory:DirectoryPage):AuthorizationPatch{
 if(entry.kind==='owner')throw new Error('站主身份不可在此修改');
 if(typeof verified_badge!=='boolean')throw new Error('认证状态格式异常');
 const text=reason.trim();if(!text||text.length>200)throw new Error('请输入1至200字授权理由');
 if(grants.length>20)throw new Error('授权范围过多');
 const chosen=new Set<string>();for(const grant of grants){
  const key=grantKey(grant);if(chosen.has(key))throw new Error('不能重复授予相同权限');chosen.add(key);
  // Existing grants remain removable even if their room is now unavailable;
  // no new grant may be given outside the actual permission catalog.
  if(entry.grants.some(g=>grantKey(g)===key))continue;
  const available=directory.available_roles.find(r=>r.role===grant.role&&r.enabled);
  if(!available||grant.role!=='chat_moderator'||available.scope_kind!=='room'||!directory.rooms.some(r=>grant.scope==='room:'+r.id))throw new Error('该角色或授权范围尚不可用');
 }
 return {revision:entry.revision,verified_badge,grants:grants.map(g=>({role:g.role,scope:g.scope})),reason:text}
}
export const KIND_LABEL:Record<IdentityKind,string>={guest:'临时访客',email_verified:'邮箱验证访客',resident:'正式岛民',owner:'站主'};
export const ROLE_LABEL:Record<GrantRole,string>={chat_moderator:'聊天室版主',comment_moderator:'评论版主',content_editor:'内容编辑员'};
export const SOURCE_LABEL:Record<string,string>={local:'本站身份',matrix:'Matrix 互联',waline:'Waline 登录',email:'邮箱验证',oauth:'第三方授权',guest:'访客会话',other:'其他来源'};
export function capabilityLabel(key:string){if(/(?:^|[._:])retract(?:$|[._:])/.test(key))return '撤回指定房间消息';return key}
