/** Measure the real pills, not a viewport guess. The hidden pill remains measurable. */
export function fitIslandReadingTime(group:HTMLElement):boolean {
 const reading=group.querySelector<HTMLElement>('[data-island-reading-time]');
 if(!reading||!group.hasAttribute('data-island-fit-reading-time'))return false;
 const css=getComputedStyle(group), px=(n:string)=>parseFloat(n)||0;
 const available=group.getBoundingClientRect().width-px(css.paddingLeft)-px(css.paddingRight)-px(css.borderLeftWidth)-px(css.borderRightWidth);
 if(available<=0)return false;
 const gap=px(css.columnGap);let used=0;
 for(const child of Array.from(group.children)){
  const width=child.getBoundingClientRect().width;
  if(child===reading){
   const hidden=width>available+.01 || (used>0&&used+gap+width>available+.01);
   reading.toggleAttribute('data-island-reading-time-hidden',hidden);
   return hidden;
  }
  if(width<=0)continue;
  used=used>0&&used+gap+width<=available+.01 ? used+gap+width : width;
 }
 return false;
}
export function observeIslandReadingTime(group:HTMLElement):()=>void {
 let frame=0,disposed=false;
 const measure=()=>{frame=0;if(!disposed)fitIslandReadingTime(group)};
 const schedule=()=>{if(!disposed&&!frame)frame=requestAnimationFrame(measure)};
 // Measure immediately for hydration, then react to container, pill and font changes.
 measure();
 const observer=typeof ResizeObserver!=='undefined'?new ResizeObserver(schedule):null;
 observer?.observe(group);for(const child of Array.from(group.children))observer?.observe(child);
 window.addEventListener('resize',schedule,{passive:true});
 document.fonts?.addEventListener('loadingdone',schedule);void document.fonts?.ready.then(schedule);
 return ()=>{disposed=true;if(frame)cancelAnimationFrame(frame);observer?.disconnect();window.removeEventListener('resize',schedule);document.fonts?.removeEventListener('loadingdone',schedule)};
}