import {ISLAND_NAV_MAX_ITEMS,ISLAND_NAV_MAX_CHILDREN,type IslandNavigationItem} from './islandNavigation';

type Node=IslandNavigationItem;
export type NavigationDestination={kind:'top'}|{kind:'child';targetId:string};
export type NavigationTreeResult={ok:false;reason:string}|{ok:true;rows:Node[];movedId?:string;destinationId?:string;emptySourceGroupId?:string;convertedTarget?:boolean;dissolvedCount?:number};
const idValid=(id:unknown):id is string=>typeof id==='string'&&/^nav-[a-z0-9_-]{1,64}$/i.test(id);
const error=(reason:string):NavigationTreeResult=>({ok:false,reason});
const empty=(children:Node[])=>!children.some(child=>!child.separator);

/** Give old saved rows unique, deterministic IDs. Existing valid IDs survive. */
export function ensureNavigationTreeIds(rows:Node[]):Node[]{
 const reserved=new Set<string>();
 const collect=(items:Node[])=>{for(const item of items){if(idValid(item.id))reserved.add(item.id);if(item.children)collect(item.children)}};
 collect(rows);
 const used=new Set<string>();
 const visit=(items:Node[],path:number[]):Node[]=>items.map((item,index)=>{
  const indices=[...path,index];let id=item.id;
  if(!idValid(id)||used.has(id)){
   let suffix=0;
   do{id='nav-node-'+indices.join('-')+(suffix?'-'+suffix:'');suffix++}while(reserved.has(id)||used.has(id));
  }
  used.add(id);
  return {...item,id,...(item.children?{children:visit(item.children,indices)}:{})};
 });
 return visit(rows,[]);
}
type NodeRef={root:number;child?:number;node:Node;parent?:Node};
function refs(rows:Node[]):Map<string,NodeRef>|null{
 if(rows.length>ISLAND_NAV_MAX_ITEMS)return null;
 const result=new Map<string,NodeRef>();
 for(const [root,node] of rows.entries()){
  if(!idValid(node.id)||result.has(node.id))return null;
  result.set(node.id,{root,node});
  if(!node.children)continue;
  if(node.children.length>ISLAND_NAV_MAX_CHILDREN)return null;
  for(const [child,c] of node.children.entries()){
   if(!idValid(c.id)||result.has(c.id)||c.children)return null;
   result.set(c.id,{root,child,node:c,parent:node});
  }
 }
 return result;
}
function removeNode(rows:Node[],source:NodeRef):{rows:Node[];emptySourceGroupId?:string}{
 const next=[...rows];
 if(source.child===undefined){next.splice(source.root,1);return {rows:next};}
 const parent=source.parent!;
 const children=parent.children!.filter((_,index)=>index!==source.child);
 next[source.root]={...parent,children};
 return {rows:next,...(empty(children)?{emptySourceGroupId:parent.id}:{})};
}
function groupFromLink(original:Node,id:string,children:Node[]):Node {
 // Only the container's label and icon mirror the original. Its complete
 // link remains a first child, including device/identity settings and badges,
 // so the moved sibling is not accidentally restricted by the original link.
 return {id,name:original.name||'新分组',...(original.icon?{icon:original.icon}:{}),children};
}

export function moveNavigationNode(rows:Node[],sourceId:string,destination:NavigationDestination,wrapperId:string):NavigationTreeResult{
 const indexed=refs(rows);
 if(!indexed)return error('菜单标识重复、层级无效或数量超限，请先整理菜单。');
 const source=indexed.get(sourceId);
 if(!source)return error('找不到需要移动的菜单，请重新选中。');
 if(destination.kind==='top'){
  if(source.child===undefined)return error('该项目已位于顶级菜单。');
  if(rows.length>=ISLAND_NAV_MAX_ITEMS)return error('顶级菜单最多18项，请先腾出位置。');
  const result=removeNode(rows,source);result.rows.splice(source.root+1,0,source.node);
  return {ok:true,...result,movedId:sourceId};
 }
 const target=indexed.get(destination.targetId);
 if(!target||target.child!==undefined)return error('请选择一个顶级标签或下拉分组。');
 if(sourceId===destination.targetId)return error('不能将菜单迁入自身。');
 if(source.node.children)return error('分组不能嵌套，请先提升或解散其中的子项。');
 if(source.parent?.id===destination.targetId)return error('该项目已属于此分组，可直接在组内调整顺序。');
 if(target.node.separator)return error('分隔线不能作为目标分组。');
 if(target.node.children&&target.node.children.length>=ISLAND_NAV_MAX_CHILDREN)return error('该分组已经达到16个子项。');
 if(!target.node.children&&(!idValid(wrapperId)||indexed.has(wrapperId)))return error('目标分组标识冲突，请重试。');
 const result=removeNode(rows,source);
 const targetIndex=result.rows.findIndex(row=>row.id===destination.targetId);
 if(targetIndex<0)return error('目标已发生变化，请重试。');
 const targetRow=result.rows[targetIndex],converted=!targetRow.children;
 if(converted)result.rows[targetIndex]=groupFromLink(targetRow,wrapperId,[targetRow,source.node]);
 else result.rows[targetIndex]={...targetRow,children:[...targetRow.children!,source.node]};
 return {ok:true,...result,movedId:sourceId,destinationId:converted?wrapperId:destination.targetId,convertedTarget:converted};
}

export function wrapNavigationLink(rows:Node[],sourceId:string,wrapperId:string):NavigationTreeResult{
 const indexed=refs(rows),source=indexed?.get(sourceId);
 if(!indexed||!source||source.child!==undefined||source.node.children||source.node.separator)return error('请选择一个普通顶级标签转换为分组。');
 if(!idValid(wrapperId)||indexed.has(wrapperId))return error('分组标识冲突，请重试。');
 const next=[...rows];next[source.root]=groupFromLink(source.node,wrapperId,[source.node]);
 return {ok:true,rows:next,movedId:sourceId,destinationId:wrapperId,convertedTarget:true};
}
export function dissolveNavigationGroup(rows:Node[],sourceId:string):NavigationTreeResult{
 const indexed=refs(rows),source=indexed?.get(sourceId);
 if(!indexed||!source||source.child!==undefined||!source.node.children)return error('请选择一个顶级分组。');
 const children=source.node.children;
 if(rows.length-1+children.length>ISLAND_NAV_MAX_ITEMS)return error('全部子项提升会超过18个顶级菜单，请先腾出位置或逐项迁移。');
 const next=[...rows];next.splice(source.root,1,...children);
 return {ok:true,rows:next,movedId:children[0]?.id,dissolvedCount:children.length};
}

export interface NavigationMoveTarget {id:string;name:string;convert:boolean;disabled:boolean;reason?:string;count:number;restricted:boolean;position:number;conflict:boolean}
export function navigationMoveTargets(rows:Node[],sourceId:string):NavigationMoveTarget[]{
 const indexed=refs(rows),source=indexed?.get(sourceId);
 if(!indexed||!source||source.node.children)return [];
 return rows.map((target,index)=>{
  const id=target.id!,count=target.children?.length??1,convert=!target.children&&!target.separator;
  const reason=id===sourceId?'自身':source.parent?.id===id?'当前分组':target.separator?'分隔线不可作为分组':target.children&&count>=ISLAND_NAV_MAX_CHILDREN?'已满16项':undefined;
  const a=source.node.visibility??'all',b=target.visibility??'all',d1=source.node.device??'all',d2=target.device??'all';const conflict=!!target.children&&(a==='hidden'||b==='hidden'||(a!=='all'&&b!=='all'&&a!==b&&!(a==='admin'&&b==='member')&&!(a==='member'&&b==='admin'))||(d1!=='all'&&d2!=='all'&&d1!==d2));
  return {id,name:target.name||'未命名',convert,disabled:!!reason,reason,count,position:index+1,conflict,restricted:!!target.children&&((!!target.visibility&&target.visibility!=='all')||(!!target.device&&target.device!=='all'))};
 });
}
