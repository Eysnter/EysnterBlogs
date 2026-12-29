import { useEffect } from "react";

/** Keep keyboard focus in overlay rails on phones, narrow tablets and focus mode.
 * The native dialog remains the authority whenever a dialog is open.
 * Desktop inline rails are never made modal and keep ordinary keyboard order.
 */
export function useChatDrawerAccessibility(active:"left"|"right"|null, closeLeft:(value:boolean)=>void, closeRight:(value:boolean)=>void){
	useEffect(()=>{
		if(!active)return;
		const root=document.querySelector<HTMLElement>(".ec-root");
		const drawer=root?.querySelector<HTMLElement>(active==="left"?".ec-room-panel.is-open":".ec-inspector.is-open");
		if(!drawer)return;
		const opener=document.activeElement instanceof HTMLElement?document.activeElement:null;
		const close=()=>active==="left"?closeLeft(false):closeRight(false);
		const focusable=()=>Array.from(drawer.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex]'))
			.filter(el=>el.tabIndex>=0&&el.getClientRects().length>0&&getComputedStyle(el).visibility!=="hidden");
		const frame=requestAnimationFrame(()=>{
			if(document.querySelector("dialog[open]"))return;
			const first=drawer.querySelector<HTMLElement>(active==="left"?'[aria-label="关闭房间列表"]':'[aria-label="关闭信息面板"]');
			(first?.getClientRects().length?first:focusable()[0])?.focus({preventScroll:true});
		});
		const keydown=(event:KeyboardEvent)=>{
			if(event.isComposing||document.querySelector("dialog[open]"))return;
			if(event.key==="Escape"){event.preventDefault();close();return}
			if(event.key!=="Tab")return;
			const items=focusable();if(!items.length)return;
			const first=items[0],last=items[items.length-1],now=document.activeElement;
			if(!drawer.contains(now)||(event.shiftKey&&now===first)||(!event.shiftKey&&now===last)){
				event.preventDefault();(event.shiftKey?last:first).focus({preventScroll:true});
			}
		};
		document.addEventListener("keydown",keydown);
		return()=>{
			cancelAnimationFrame(frame);document.removeEventListener("keydown",keydown);
			requestAnimationFrame(()=>{
				if(document.querySelector("dialog[open]"))return;
				const focusNow=document.activeElement;
				if(focusNow!==document.body&&!drawer.contains(focusNow))return;
				const fallback=root?.querySelector<HTMLElement>(active==="left"?'.ec-room-top [aria-label="打开房间列表"]':".ec-room-extras");
				const target=opener&&opener!==document.body&&opener.isConnected&&opener.getClientRects().length?opener:fallback;
				if(target?.getClientRects().length)target.focus({preventScroll:true});
			});
		};
	},[active,closeLeft,closeRight]);
}

