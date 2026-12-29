/** Three-card mode adds one original card and one gap instead of squeezing. */
export type IslandWideGridSides='dual'|'left'|'right'|'none';
export interface IslandWideGridConfig {pageWidthDual:number;pageWidthSingle:number;pageWidthSolo:number;sidebarLeftWidth:number;sidebarRightWidth:number;columnGap:number}
const ARTICLE_GAP=18, SIDE_PADDING=32, VIEWPORT_ALLOWANCE=20;
export function islandWideGridGeometry(g:IslandWideGridConfig,sides:IslandWideGridSides){
 const count=sides==='dual'?2:sides==='none'?0:1;
 const baseWidth=count===2?g.pageWidthDual:count===1?g.pageWidthSingle:g.pageWidthSolo;
 const innerWidth=baseWidth-SIDE_PADDING;
 const sideCap=innerWidth*(count===2?.28:.42);
 const leftWidth=sides==='dual'||sides==='left'?Math.min(g.sidebarLeftWidth,sideCap):0;
 const rightWidth=sides==='dual'||sides==='right'?Math.min(g.sidebarRightWidth,sideCap):0;
 const contentWidth=innerWidth-leftWidth-rightWidth-count*g.columnGap;
 const cardWidth=(contentWidth-ARTICLE_GAP)/2;
 const expandedWidth=baseWidth+cardWidth+ARTICLE_GAP;
 return {baseWidth,contentWidth,leftWidth,rightWidth,cardWidth,expandedWidth,minViewportWidth:Math.max(1280,Math.ceil(expandedWidth+VIEWPORT_ALLOWANCE))};
}
/** SSR media rules work in script-free design previews and resize without JS. */
export function islandWideGridCss(g:IslandWideGridConfig):string{
 const choices=[['dual',':not(.ij-stage--single,.ij-stage--no-left,.ij-stage--no-right)'],['left','.ij-stage--no-right'],['right','.ij-stage--no-left'],['none','.ij-stage--single']] as const;
 const px=(value:number)=>`${Number(value.toFixed(5))}px`;
 return choices.map(([sides,modifier])=>{
  const d=islandWideGridGeometry(g,sides);
  if(![d.expandedWidth,d.cardWidth,d.leftWidth,d.rightWidth,d.minViewportWidth].every(Number.isFinite)||d.cardWidth<=0)return '';
  const root=`html[data-site-theme="island-journal"][data-ij-list="grid-wide-3"]`;
  const stage=`#island-home-content.ij-stage[data-ij-home-grid="true"]${modifier}`;
  const target=`${root} ${stage}:not(:has(.ij-reading-toggle[aria-pressed="true"])):has(.ij-post-grid>[data-center-card="home-post-card"])`;
  const header=`${root}:not([data-ij-nav-width="full"]):not([data-ij-nav-width="custom"]):has(${stage} .ij-post-grid>[data-center-card="home-post-card"]):not(:has(${stage} .ij-reading-toggle[aria-pressed="true"])) .ij-header-shell`;
  const tracks=[d.leftWidth?px(d.leftWidth):'', 'minmax(0,1fr)', d.rightWidth?px(d.rightWidth):''].filter(Boolean).join(' ');
  const grid=target+" .ij-post-grid";
  const tall='.ij-post-card[data-widget-min-height="true"]';
  const normal='.ij-post-card:not([data-widget-min-height="true"])';
  const row=grid+':has(>'+tall+')';
  const affected=[
   row+' > .ij-post-card:nth-child(3n+1):has(+ '+tall+',+ .ij-post-card + '+tall+')',
   row+' > '+tall+':nth-child(3n+1) + .ij-post-card',
   row+' > '+tall+':nth-child(3n+1) + .ij-post-card + .ij-post-card',
   row+' > .ij-post-card:nth-child(3n+2):has(+ '+tall+')',
   row+' > '+tall+':nth-child(3n+2) + .ij-post-card'
  ].join(',');
  const independentHeight=grid+':has(>'+tall+') > '+normal+'{height:100%;align-self:stretch}'+affected+'{height:auto;align-self:start}';
  return `@media(min-width:${d.minViewportWidth}px){${target}{max-width:${px(d.expandedWidth)};grid-template-columns:${tracks}}${target} .ij-post-grid:has(>[data-center-card="home-post-card"]){grid-template-columns:repeat(3,minmax(0,1fr))}${independentHeight}${header}{max-width:${px(d.expandedWidth)};width:min(100%,${px(d.expandedWidth)})}}`;
 }).join('\n');
}