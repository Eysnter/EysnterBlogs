export const ANIMAL_AVATARS=([
 {id:"rabbit",label:"兔子",name:"Rabbit",tone:"#e8b8c0"},
 {id:"cat",label:"小猫",name:"Cat",tone:"#f2ca90"},
 {id:"dog",label:"小狗",name:"Dog",tone:"#dfbe98"},
 {id:"hamster",label:"仓鼠",name:"Hamster",tone:"#f5d4a5"},
 {id:"hedgehog",label:"刺猬",name:"Hedgehog",tone:"#cfb59d"},
 {id:"bear",label:"小熊",name:"Bear",tone:"#d1bc9f"},
 {id:"fox",label:"狐狸",name:"Fox",tone:"#e5a479"},
 {id:"raccoon",label:"浣熊",name:"Raccoon",tone:"#c4cad4"},
 {id:"otter",label:"海獭",name:"Otter",tone:"#c4d7d2"},
 {id:"penguin",label:"企鹅",name:"Penguin",tone:"#b6d4e8"},
 {id:"frog",label:"青蛙",name:"Frog",tone:"#b9d6aa"},
 {id:"sparrow",label:"团雀",name:"Sparrow",tone:"#e0b5a9"},
] as const satisfies readonly {id:string;label:string;name:string;tone:string}[]).map(a=>({...a,src:"/assets/island-passport/avatars/"+a.id+".svg"}));
export type AnimalAvatarId=typeof ANIMAL_AVATARS[number]["id"];
type AvatarSource="animal"|"upload"|"provider"|null;
export type IslandAvatarIdentity={public_id?:string|null;id?:string|number|null;avatar_animal?:string|null;avatar_source?:AvatarSource;avatar_url?:string|null};
export const animalAvatarURL=(id:AnimalAvatarId)=>"/assets/island-passport/avatars/"+id+".svg";
export const isAnimalAvatar=(id:unknown):id is AnimalAvatarId=>ANIMAL_AVATARS.some(a=>a.id===id);
export function avatarAnimalFor(id:string|number|null|undefined):AnimalAvatarId{
 const seed=String(id??"anonymous")||"anonymous";let hash=2166136261;
 for(const byte of new TextEncoder().encode(seed))hash=Math.imul(hash^byte,16777619)>>>0;
 return ANIMAL_AVATARS[hash%ANIMAL_AVATARS.length].id;
}
const providerPatterns=[/^https:\/\/(?:thirdqq|q)\.qlogo\.cn\/(?=[A-Za-z0-9_-]{0,127}[A-Za-z])[A-Za-z0-9_-]{1,128}\/(?=[A-Za-z0-9_-]{0,127}[A-Za-z])[A-Za-z0-9_-]{1,128}\/(?:0|30|40|50|100|140|160|640)$/, /^https:\/\/avatars\.githubusercontent\.com\/u\/[1-9][0-9]{0,15}(?:\?v=4)?$/, /^https:\/\/lh3\.googleusercontent\.com\/(?:a|a-)\/[A-Za-z0-9_-]{1,240}(?:=s[0-9]{1,4}(?:-c)?)?$/, /^https:\/\/(?:thirdqq|q)\.qlogo\.cn\/qqapp\/[0-9]{1,20}\/(?=[A-Za-z0-9_-]{0,127}[A-Za-z])[A-Za-z0-9_-]{8,128}\/(?:40|100|140)$/, /^https:\/\/qzapp\.qlogo\.cn\/qzapp\/[0-9]{1,20}\/(?=[A-Fa-f0-9]{0,31}[A-Fa-f])[A-Fa-f0-9]{32}\/(?:30|50|100)$/];
function trustedQQ(value:string):string|undefined{
 const match=/^https:\/\/(thirdqq|q)\.qlogo\.cn\/g\?([A-Za-z0-9_&=-]+)$/.exec(value);
 if(!match)return;
 const fields:Record<string,string>=Object.create(null);
 for(const pair of match[2].split("&")){const part=/^(b|k|s|t)=([A-Za-z0-9_-]+)$/.exec(pair);if(!part||Object.hasOwn(fields,part[1]))return;fields[part[1]]=part[2]}
 const {b,k,s,t}=fields;
 if(b!=="oidb"&&!(b==="sdk"&&match[1]==="thirdqq"))return;
 if(!k||!(b==="sdk"?/^(?=[A-Za-z0-9_-]{0,127}[A-Za-z])[A-Za-z0-9_-]{16,128}$/:/^(?=[A-Za-z0-9_-]{0,127}[A-Za-z])[A-Za-z0-9_-]{8,128}$/).test(k))return;
 if(!(b==="sdk"?/^(?:40|100|140|640)$/:/^(?:40|100|140)$/).test(s||""))return;
 if(t!==undefined&&!/^[0-9]{1,13}$/.test(t))return;
 return "https://"+match[1]+".qlogo.cn/g?b="+b+"&k="+k+"&s="+s+(t===undefined?"":"&t="+t);
}
export function safeIslandAvatarURL(value:unknown,source:AvatarSource|undefined):string|undefined{
 if(typeof value!=="string"||value.length>300||/[\s\\\u0000-\u001f]/.test(value))return;
 if(source==="upload"&&(/^\/api\/chat\/profile\/avatars\/[1-9][0-9]{0,15}\/[a-f0-9]{32}$/.test(value)||/^\/api\/chat\/guest\/avatars\/[1-9][0-9]{0,15}$/.test(value)||/^\/(?:uploads|media)\/(?:[a-z0-9_-]+\/)*[a-z0-9_-]+\.(?:png|jpe?g|gif|webp)$/i.test(value)||/^\/api\/(?:island-passport|passport)\/avatars\/[1-9][0-9]{0,15}$/.test(value)))return value;
 if(source==="provider")return providerPatterns.some(pattern=>pattern.test(value))?value:trustedQQ(value);
}
export type ResolvedIslandAvatar={kind:"animal"|"image";animal:AnimalAvatarId;src:string};
export function resolveIslandAvatar(identity:IslandAvatarIdentity={},imageFailed=false):ResolvedIslandAvatar{
 const animal=isAnimalAvatar(identity.avatar_animal)?identity.avatar_animal:avatarAnimalFor(identity.public_id??identity.id);
 const local={kind:"animal" as const,animal,src:animalAvatarURL(animal)};
 if(identity.avatar_source==="animal"||imageFailed)return local;
 const source=safeIslandAvatarURL(identity.avatar_url,identity.avatar_source);
 return source?{kind:"image",animal,src:source}:local;
}
