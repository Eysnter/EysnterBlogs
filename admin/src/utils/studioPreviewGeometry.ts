// Preview-only presentation. Never change the logical device or front-end layout.
export function studioPreviewGeometry({
  logicalWidth, logicalHeight, contentWidth, viewportWidth, viewportHeight, device, zoom,
}: {
  logicalWidth: number; logicalHeight: number; contentWidth: number;
  viewportWidth: number; viewportHeight: number;
  device: 'desktop' | 'tablet' | 'mobile'; zoom: string;
}) {
  const available = Math.max(1, viewportWidth);
  const readable = zoom === 'readable';
  const focused = readable && device === 'desktop';
  const visibleLogicalWidth = focused ? Math.min(logicalWidth, contentWidth) : logicalWidth;
  const fitWidth = device === 'desktop'
    ? available / visibleLogicalWidth
    : Math.min(1, available / visibleLogicalWidth);
  const scale = readable || zoom === 'device' ? fitWidth
    : zoom === 'fit' ? Math.min(fitWidth, Math.max(1, viewportHeight) / logicalHeight)
    : Number(zoom);
  const shownWidth = readable || zoom === 'device'
    ? Math.min(available, visibleLogicalWidth * scale)
    : visibleLogicalWidth * scale;
  return { readable, focused, visibleLogicalWidth, scale, shownWidth };
}

type IslandWideGridPreviewInput = {
  pageWidthDual:number; pageWidthSingle:number; pageWidthSolo:number;
  sidebarLeftWidth:number; sidebarRightWidth:number; columnGap:number;
  listMode:string; scope:string; sides:'both'|'left'|'right'|'none'; viewportWidth:number;
};
/** Match the public Island stage's baseline padding, side caps and 18px article gap.
 * The selected logical viewport (not the scaled canvas/drawer width) enables expansion. */
export function islandWideGridPreviewGeometry(input:IslandWideGridPreviewInput){
 const {sides,viewportWidth}=input,hasLeft=sides==='left'||sides==='both',hasRight=sides==='right'||sides==='both';
 const baselineWidth=sides==='both'?input.pageWidthDual:sides==='none'?input.pageWidthSolo:input.pageWidthSingle;
 const inner=baselineWidth-32,sideCap=inner*(sides==='both'?.28:.42);
 const sidebarLeftWidth=hasLeft?Math.min(input.sidebarLeftWidth,sideCap):0,sidebarRightWidth=hasRight?Math.min(input.sidebarRightWidth,sideCap):0;
 const cardWidth=(inner-sidebarLeftWidth-sidebarRightWidth-(Number(hasLeft)+Number(hasRight))*input.columnGap-18)/2;
 const expandedWidth=baselineWidth+cardWidth+18;
 const threshold=Math.max(1280,Math.ceil(expandedWidth+20));
 const active=input.scope==='home'&&input.listMode==='grid-wide-3'&&cardWidth>0&&viewportWidth>=threshold;
 return {active,baselineWidth,stageWidth:active?expandedWidth:baselineWidth,sidebarLeftWidth,sidebarRightWidth,cardWidth,threshold};
}