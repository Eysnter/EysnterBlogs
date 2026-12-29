import test from "node:test";
import * as nextPrefs from "../src/components/chat/chat-preferences.ts";
import assert from "node:assert/strict";
import {CHAT_PREFERENCES_KEY,DEFAULT_CHAT_PREFERENCES,normalizeChatPreferences,readChatPreferences,writeChatPreference,shouldSendChatMessage,effectiveChatThreadMode,createMentionSoundNotifier,isAddressedChatMessage} from "../src/components/chat/chat-preferences.ts";

test("defaults, invalid storage, and real browser preference round-trip",()=>{
 assert.deepEqual(DEFAULT_CHAT_PREFERENCES,{sendMode:"enter",mentionSound:false,threadMode:"panel",newMessageSound:false,doNotDisturb:false,autoLoadImages:true});
 assert.deepEqual(normalizeChatPreferences({sendMode:"bad",mentionSound:"true",threadMode:"bad",token:"never persist"}),DEFAULT_CHAT_PREFERENCES);
 const data=new Map(),store={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)};
 assert.deepEqual(readChatPreferences(store),DEFAULT_CHAT_PREFERENCES);
 writeChatPreference("sendMode","ctrl-enter",store);
 writeChatPreference("mentionSound",true,store);
 writeChatPreference("threadMode","modal",store);
 assert.deepEqual(readChatPreferences(store),{sendMode:"ctrl-enter",mentionSound:true,threadMode:"modal",newMessageSound:false,doNotDisturb:false,autoLoadImages:true});
 assert.deepEqual(Object.keys(JSON.parse(data.get(CHAT_PREFERENCES_KEY))).sort(),["autoLoadImages","doNotDisturb","mentionSound","newMessageSound","sendMode","threadMode"]);
 data.set(CHAT_PREFERENCES_KEY,'{broken');
 assert.deepEqual(readChatPreferences(store),DEFAULT_CHAT_PREFERENCES);
 const denied={getItem(){throw Error("unavailable")},setItem(){throw Error("unavailable")}};
 assert.doesNotThrow(()=>writeChatPreference("sendMode","ctrl-enter",denied));
});
test("send shortcut honors mode, never sends during Chinese IME or key repeats or modifier conflicts",()=>{
 const E=overrides=>({key:"Enter",ctrlKey:false,shiftKey:false,altKey:false,metaKey:false,...overrides});
 assert.equal(shouldSendChatMessage("enter",E({})),true);
 assert.equal(shouldSendChatMessage("ctrl-enter",E({ctrlKey:true})),true);
 for(const event of [E({shiftKey:true}),E({ctrlKey:true}),E({altKey:true}),E({metaKey:true}),E({repeat:true}),E({isComposing:true}),E({keyCode:229}),E({nativeEvent:{isComposing:true}}),E({nativeEvent:{keyCode:229}}),E({key:"a"}),E({defaultPrevented:true})])assert.equal(shouldSendChatMessage("enter",event),false);
 for(const event of [E({}),E({ctrlKey:true,shiftKey:true}),E({ctrlKey:true,altKey:true}),E({ctrlKey:true,isComposing:true}),E({ctrlKey:true,nativeEvent:{isComposing:true}}),E({ctrlKey:true,metaKey:true}),E({ctrlKey:true,repeat:true})])assert.equal(shouldSendChatMessage("ctrl-enter",event),false);
});
test("thread opens in selected surface on desktop and accessible modal on small screens",()=>{
 assert.equal(effectiveChatThreadMode("panel",false),"panel");
 assert.equal(effectiveChatThreadMode("modal",false),"modal");
 assert.equal(effectiveChatThreadMode("panel",true),"modal");
 assert.equal(effectiveChatThreadMode("modal",true),"modal");
});
test("incoming mention/reply matches stable same-room author ID only, not display names",()=>{
 const msgs=[{id:10,room_id:3,author:{id:7,nickname:"same"}},{id:11,room_id:3,author:{id:8,nickname:"same"}},{id:12,room_id:4,author:{id:7}}];
 const message={id:22,room_id:3,author:{id:9},mention_ids:[]};
 assert.equal(isAddressedChatMessage({...message,mention_ids:[7]},7,msgs),true);
 assert.equal(isAddressedChatMessage({...message,reply_to_id:10},7,msgs),true);
 assert.equal(isAddressedChatMessage({...message,thread_root_id:10},7,msgs),true);
 assert.equal(isAddressedChatMessage({...message,reply_to_id:11,reply_to:{author_name:"same"}},7,msgs),false);
 assert.equal(isAddressedChatMessage({...message,reply_to_id:12},7,msgs),false);
 assert.equal(isAddressedChatMessage({...message,reply_to_id:999,reply_to:{author_name:"same"}},7,msgs),false);
 assert.equal(isAddressedChatMessage({...message,author:{id:7},mention_ids:[7]},7,msgs),false);
 assert.equal(isAddressedChatMessage({...message,mention_ids:[7],retracted_at:"2026-01-01"},7,msgs),false);
});
test("sound notifier opt-in, mention/reply only, idempotent, rate-limited, own messages silent",async()=>{
 let enabled=false,clock=0,plays=0;
 const notify=createMentionSoundNotifier(()=>enabled,async()=>{plays++;return true},()=>clock);
 const N=(messageId,extra={})=>({roomId:3,messageId,mention:true,...extra});
 assert.equal(await notify(N(1)),false);
 enabled=true;
 assert.equal(await notify(N(1,{own:true})),false);
 assert.equal(await notify(N(1,{mention:false,reply:false})),false);
 assert.equal(await notify(N(-1)),false);
 assert.equal(await notify(N(1)),true);
 clock+=1201;
 assert.equal(await notify(N(1)),false); // duplicate WebSocket frame
 assert.equal(await notify(N(2,{mention:false,reply:true})),true);
 assert.equal(await notify(N(3)),false); // burst coalesced
 clock+=1201;
 assert.equal(await notify(N(3)),false); // no delayed replay
 assert.equal(await notify(N(4)),true);
 assert.equal(plays,3);
});
test("legacy preferences gain safe defaults, new controls persist and reject malformed values",()=>{
 const store={raw:JSON.stringify({sendMode:"ctrl-enter",mentionSound:true,threadMode:"modal"}),getItem(){return this.raw},setItem(_,v){this.raw=v}};
 assert.deepEqual(readChatPreferences(store),{sendMode:"ctrl-enter",mentionSound:true,threadMode:"modal",newMessageSound:false,doNotDisturb:false,autoLoadImages:true});
 writeChatPreference("autoLoadImages",false,store);writeChatPreference("newMessageSound",true,store);writeChatPreference("doNotDisturb",true,store);
 assert.equal(readChatPreferences(store).autoLoadImages,false);assert.equal(readChatPreferences(store).newMessageSound,true);assert.equal(readChatPreferences(store).doNotDisturb,true);
 assert.equal(normalizeChatPreferences({autoLoadImages:"false",newMessageSound:1,doNotDisturb:1}).autoLoadImages,true);
 assert.equal(normalizeChatPreferences({autoLoadImages:"false",newMessageSound:1,doNotDisturb:1}).newMessageSound,false);
 assert.equal(normalizeChatPreferences({autoLoadImages:"false",newMessageSound:1,doNotDisturb:1}).doNotDisturb,false);
});
test("image and sticker downloads require explicit action when auto-loading disabled",()=>{
 const load=nextPrefs.shouldLoadChatAttachment;
 for(const kind of [undefined,"image","sticker"]){assert.equal(load(kind,false,true,false),false);assert.equal(load(kind,false,false,true),true);assert.equal(load(kind,true,false,false),false);assert.equal(load(kind,true,true,false),true)}
 assert.equal(load("audio",false,true,false),true);assert.equal(load("file",false,false,false),false);
});
test("numeric reading size is bounded while old presets continue working",()=>{
 for(const val of [12,13,14,15,16,17,18,"small","medium","large"])assert.equal(nextPrefs.normalizeChatMessageSize(val),val);
 for(const val of [11,19,15.5,"18",{},null,undefined])assert.equal(nextPrefs.normalizeChatMessageSize(val),"medium");
});
test("new-message and mention audio share a notifier; DND wins, own messages never sound, duplicates coalesce",async()=>{
 let settings={...DEFAULT_CHAT_PREFERENCES,newMessageSound:true,mentionSound:true},clock=0,plays=0;
 const notify=nextPrefs.createLiveChatSoundNotifier(()=>settings,async()=>{plays++;return true},()=>clock);
 const n=(id,extra={})=>({roomId:1,messageId:id,...extra});
 assert.equal(await notify(n(1,{own:true})),false);
 assert.equal(await notify(n(1,{mention:true})),true);assert.equal(await notify(n(2)),false);
 clock+=1300;assert.equal(await notify(n(1,{mention:true})),false);assert.equal(await notify(n(3)),true);
 settings={...settings,doNotDisturb:true};clock+=1300;assert.equal(await notify(n(4,{mention:true})),false);
 assert.equal(nextPrefs.allowChatLiveNotice(settings),false);settings={...settings,doNotDisturb:false,newMessageSound:false};
 assert.equal(nextPrefs.allowChatLiveNotice(settings),true);assert.equal(await notify(n(5)),false);assert.equal(await notify(n(6,{mention:true})),true);assert.equal(plays,3);
});