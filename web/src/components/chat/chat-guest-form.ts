export function validGuestEmail(value:string):boolean{return value.trim().length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())}
export function validGuestWebsite(value:string):boolean{if(!value.trim())return true;try{const url=new URL(value.trim());return value.trim().length<=512&&["https:","http:"].includes(url.protocol)&&!!url.hostname&&!url.username&&!url.password}catch{return false}}
