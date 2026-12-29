/** Context actions limited to the selected message and safe HTTP(S) links. */
export type MessageContext={selection?:string;link?:string;attachmentId?:number};
export function contextForMessage(row:HTMLElement,target:EventTarget|null,selection:Selection|null=window.getSelection()):MessageContext{
 const context:MessageContext={};
 const el=target instanceof Element?target:null;
 const text=row.querySelector(".ec-message-text");
 if(text&&selection&&!selection.isCollapsed&&selection.anchorNode&&selection.focusNode&&text.contains(selection.anchorNode)&&text.contains(selection.focusNode)){
  const selected=selection.toString().trim();if(selected)context.selection=selected.slice(0,8000);
 }
 const anchor=el?.closest("a[href]");
 if(anchor&&row.contains(anchor)&&text?.contains(anchor)){
  try{const url=new URL(anchor.getAttribute("href")||"",window.location.origin);if(["http:","https:"].includes(url.protocol)&&!url.username&&!url.password)context.link=url.href}catch{/* malformed or unsafe */}
 }
 const attachment=el?.closest("[data-chat-attachment-id]");
 if(attachment&&row.contains(attachment)){const id=Number(attachment.getAttribute("data-chat-attachment-id"));if(Number.isSafeInteger(id)&&id>0)context.attachmentId=id}
 return context;
}
