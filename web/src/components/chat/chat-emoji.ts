export type EmojiGroup="mood"|"gesture"|"island"|"life";
export type EmojiTab=EmojiGroup|"all"|"recent"|"favorite";
const groups:Record<EmojiGroup,Array<[string,string]>>={
 mood:[["😊","微笑 开心"],["😂","笑哭 哈哈"],["🥰","喜欢 爱"],["😎","酷 墨镜"],["🤔","思考 疑问"],["😭","哭泣 难过"],["😴","睡觉 晚安"],["😅","尴尬"],["😆","大笑"],["🤩","惊喜 星星"],["😮","吃惊"],["🥲","感动"],["😌","安心"],["🫠","融化"],["😤","生气"],["🥺","委屈"]],
 gesture:[["👍","赞 同意"],["👋","挥手 你好"],["🫶","比心"],["🫡","敬礼"],["🙌","庆祝 举手"],["🙏","谢谢 拜托"],["👏","鼓掌"],["🤝","握手"],["✌️","胜利"],["🤍","白心"],["❤️","红心 喜欢"],["💬","聊天"]],
 island:[["😺","猫猫"],["🐾","爪印"],["🐰","兔兔"],["🦊","狐狸"],["🦦","海獭"],["🐸","青蛙"],["🌸","樱花"],["🌱","小芽"],["🌷","花朵"],["🌙","月亮 晚安"],["☀️","阳光"],["🌊","海浪"],["☁️","云朵"],["⭐","星星"],["✨","闪光"]],
 life:[["🍵","茶 喝茶"],["🍪","饼干"],["🍰","蛋糕"],["🧋","奶茶"],["☕","咖啡"],["🎵","音乐"],["🎉","庆祝 彩带"],["💡","灵感 灯泡"],["🚀","火箭"],["🔥","火焰 热乎"],["🌧️","下雨"],["📚","读书"],["✉️","来信"],["🎈","气球"],["🎮","游戏"]]
};
export const CHAT_EMOJI_OPTIONS=Object.entries(groups).flatMap(([group,items])=>items.map(([emoji,label])=>({emoji,label,group:group as EmojiGroup})));
const byEmoji=new Map(CHAT_EMOJI_OPTIONS.map(x=>[x.emoji,x]));
export interface ChatEmojiPrefs {recent:string[];favorites:string[]}
export const EMOJI_PREF_KEY="eysnter-chat-emoji-v1";
const clean=(value:unknown,limit:number)=>Array.isArray(value)?[...new Set(value.filter((v):v is string=>typeof v==="string"&&byEmoji.has(v)))].slice(0,limit):[];
export function normalizeEmojiPrefs(value:unknown):ChatEmojiPrefs{const p=value&&typeof value==="object"?value as Partial<ChatEmojiPrefs>:{};return {recent:clean(p.recent,18),favorites:clean(p.favorites,36)}}
export function rememberEmoji(p:ChatEmojiPrefs,emoji:string){return normalizeEmojiPrefs({...p,recent:[emoji,...p.recent]})}
export function toggleFavoriteEmoji(p:ChatEmojiPrefs,emoji:string){return normalizeEmojiPrefs({...p,favorites:p.favorites.includes(emoji)?p.favorites.filter(x=>x!==emoji):[emoji,...p.favorites]})}
export function filterChatEmoji(tab:EmojiTab,query:string,chosen:string[]){const items=tab==="recent"||tab==="favorite"?clean(chosen,36).map(x=>byEmoji.get(x)!):tab==="all"?CHAT_EMOJI_OPTIONS:CHAT_EMOJI_OPTIONS.filter(x=>x.group===tab);const q=query.trim().toLocaleLowerCase();return items.filter(x=>!q||`${x.label} ${x.emoji}`.toLocaleLowerCase().includes(q))}