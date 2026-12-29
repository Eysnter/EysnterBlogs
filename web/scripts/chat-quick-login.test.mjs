import {test} from "node:test";
import assert from "node:assert/strict";
import {WALINE_LAST_ACCOUNT_KEY,readWalineLastAccount,rememberWalineLastAccount,forgetWalineLastAccount,walineAccountId,clearWalineUser,storeWalineUser,WALINE_USER_KEY} from "../src/components/chat/chat-waline-session.ts";
const server="https://example.test/waline";
function storageFixture(){
 const map=new Map();const storage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};
 return {map,storage};
}
test("last account hint is minimal, scoped and never contains login credentials",()=>{
 const {map,storage}=storageFixture();
 const user={objectId:42,display_name:"Island friend",token:"old.bearer",email:"secret@example.test",avatar:"https://old.example/image",url:"https://old.example",type:"admin"};
 assert.equal(rememberWalineLastAccount(user,server,storage),true);
 const hint=readWalineLastAccount(server,storage);
 assert.equal(hint.id,"42");assert.equal(hint.name,"Island friend");assert.equal(hint.server,server);
 assert.deepEqual(Object.keys(JSON.parse(map.get(WALINE_LAST_ACCOUNT_KEY))).sort(),["id","name","rememberedAt","server"]);
 assert.equal(readWalineLastAccount("https://another.test/waline",storage),null);
 assert.equal(walineAccountId({objectId:42}),"42");assert.equal(walineAccountId({objectId:"42"}),"42");
 assert.equal(walineAccountId({objectId:"<script>"}),null);
 forgetWalineLastAccount(storage);assert.equal(readWalineLastAccount(server,storage),null)
});
test("logout retains only non-authorizing hint and never old token",()=>{
 const orig=globalThis.localStorage,origSession=globalThis.sessionStorage;
 const {map,storage}=storageFixture();
 Object.defineProperty(globalThis,"localStorage",{value:storage,configurable:true});Object.defineProperty(globalThis,"sessionStorage",{value:storage,configurable:true});
 try{
  assert.equal(storeWalineUser({token:"fixture.old",objectId:7,display_name:"Last islander"},server),true);
  storage.setItem("TOKEN","fixture.old");
  assert.equal(clearWalineUser("fixture.old"),true);
  assert.equal(map.has(WALINE_USER_KEY),false);assert.equal(map.has("TOKEN"),false);
  assert.deepEqual(readWalineLastAccount(server,storage).id,"7");
  assert.equal(map.get(WALINE_LAST_ACCOUNT_KEY).includes("fixture.old"),false);
 }finally{Object.defineProperty(globalThis,"localStorage",{value:orig,configurable:true});Object.defineProperty(globalThis,"sessionStorage",{value:origSession,configurable:true})}
});
test("invalid or expired local hints do not become a reusable account",()=>{
 const {storage}=storageFixture();
 storage.setItem(WALINE_LAST_ACCOUNT_KEY,JSON.stringify({id:"a",name:"Past",server,rememberedAt:Date.now()-31*24*60*60*1000}));
 assert.equal(readWalineLastAccount(server,storage),null);
 assert.equal(rememberWalineLastAccount({token:"fake",display_name:"Missing ID"},server,storage),false);
});