const test=require('node:test'),assert=require('node:assert/strict'),jwt=require('jsonwebtoken');
const {createPassportBridge,validateBody}=require('./passport-bridge.cjs');
const secret='synthetic-passport-bridge-secret-not-live-2026',key='synthetic-waline-signing-secret-not-live-2026';
const user={public_id:'12345678-1234-4234-9234-123456789abc',nickname:'Island Friend',avatar_url:'/assets/island-passport/avatars/fox.svg',website_url:'https://example.com',kind:'verified_guest'};
const note={path:'/guestbook/',comment:'Hello island'};
function fixture({strict=true,enabled=true}={}){
 const rows=new Map();let next=9,shadow=0;const users=new Map([[5,{id:5,type:'guest'}],[8,{id:8,type:'administrator'}]]),calls=[];
 const env={WALINE_PASSPORT_BRIDGE_SECRET:secret,WALINE_PASSPORT_BRIDGE_ENABLED:String(enabled),WALINE_PASSPORT_REQUIRED:String(strict),JWT_TOKEN:key};
 const data={};
 const execute=async(sql,args)=>{
  calls.push({sql,args});
  if(sql.includes('SHA2(CAST'))return [[{id:5,type:'guest'}]];
  if(sql.startsWith('SELECT p.user_id')){const id=rows.get(args[0]);return [id?[{user_id:id,type:'guest'}]:[]]}
  if(sql.startsWith('INSERT INTO wl_Users')){const id=next++;users.set(id,{id,type:'guest'});shadow++;assert.match(args[1],/^passport-[a-f0-9]{64}@passport\.invalid$/);assert.match(args[2],/^passport-only\$[a-f0-9]{64}$/);return [{insertId:id}]}
  if(sql.startsWith('INSERT INTO wl_PassportIdentity')){rows.set(args[0],args[1]);return [{}]}
  if(sql.startsWith('UPDATE wl_Users'))return [{}];
  if(sql.includes('FROM wl_Comment'))return [[{id:1,rid:null,pid:null},{id:2,rid:1,pid:1}].filter(x=>args.includes(x.id))];
  if(sql.startsWith('SELECT id,type FROM wl_Users WHERE id='))return [users.has(Number(args[0]))?[users.get(Number(args[0]))]:[]];
  throw Error('Unexpected SQL: '+sql)
 };
 const db={execute,beginTransaction:async()=>{},commit:async()=>{},rollback:async()=>{},release(){}};
 const pool={execute,query:async sql=>{calls.push({sql});return [[]]},getConnection:async()=>db};
 const fetchImpl=async(url,opt)=>{
  assert.equal(url,'http://127.0.0.1:18800/api/comment');
  assert.equal(opt.redirect,'error');
  data.uid=jwt.verify(opt.headers.authorization.slice(7),key,{algorithms:['HS256']});
  data.payload=JSON.parse(opt.body);
  return new Response(JSON.stringify({errno:0,data:{objectId:73,status:'waiting',mail:'must-never-be-returned',token:'never'}}),{status:200})
 };
 return {bridge:createPassportBridge({env,pool,localOrigin:'http://127.0.0.1:18800',fetchImpl}),calls,data,shadow:()=>shadow}
}
test('only server verified author creates one stable Waline account, official moderation and no private values returned',async()=>{
 const f=fixture();
 assert.equal(f.bridge.secretMatch(secret),true);assert.equal(f.bridge.secretMatch('no'),false);
 for(let i=0;i<2;i++){
  assert.deepEqual(await f.bridge.create({author:user,comment:note}),{code:200,body:{ok:true,comment_id:73,status:'waiting'}});
  assert.equal(f.data.uid,'9');assert.equal(f.data.payload.nick,user.nickname);assert.equal(f.data.payload.url,note.path);assert.match(f.data.payload.mail,/@passport\.invalid$/);
 }
 assert.equal(f.shadow(),1);
 assert.ok(!f.calls.some(x=>String(x.sql).includes('WHERE email=')));
});
test('exact existing OAuth subject, no shadow account or automatic profile merge',async()=>{
 const f=fixture();
 const author={...user,kind:'waline',subject_hash:'a'.repeat(64)};
 assert.equal((await f.bridge.create({author,comment:note})).code,200);
 assert.equal(f.data.uid,'5');assert.equal(f.shadow(),0);assert.ok(!f.calls.some(x=>x.sql.startsWith('UPDATE wl_Users')));
 assert.equal((await f.bridge.create({author:{...author,sync_nickname:true},comment:note})).code,200);
 assert.ok(f.calls.some(x=>x.sql.includes('SET display_name=? WHERE')));
});
test('invalid user fields, cross-page/removed replies and anonymous strict bypass rejected',async()=>{
 const f=fixture();
 for(const author of [{...user,role:'admin'},{...user,email:'x@personal.invalid'},{...user,kind:'owner'},{...user,subject_hash:'a'.repeat(64)}])assert.equal(validateBody({author,comment:note}),null);
 for(const comment of [{...note,url:'https://evil.invalid'},{...note,mail:'x'},{...note,path:'https://evil.invalid'},{...note,pid:1},{...note,user_id:5}])assert.equal(validateBody({author:user,comment}),null);
 assert.equal((await f.bridge.create({author:user,comment:{...note,pid:3,rid:1}})).code,400);
 assert.equal((await f.bridge.create({author:user,comment:{...note,pid:2,rid:1}})).code,200);
 assert.equal(await f.bridge.allowsStockWrite({headers:{}}),false);
 assert.equal(await f.bridge.allowsStockWrite({headers:{authorization:'Bearer invalid'}}),false);
 assert.equal(await f.bridge.allowsStockWrite({headers:{authorization:'Bearer '+jwt.sign('5',key)}}),true);
 assert.equal(await f.bridge.allowsStockWrite({headers:{authorization:'Bearer '+jwt.sign('8',key)}}),true);
 assert.equal(await f.bridge.allowsStockWrite({headers:{authorization:'Bearer '+jwt.sign('99',key)}}),false);
 assert.equal(await fixture({strict:false}).bridge.allowsStockWrite({headers:{}}),true);
 assert.equal(await fixture({enabled:false}).bridge.allowsStockWrite({headers:{}}),false);
 assert.equal((await fixture({enabled:false}).bridge.create({author:user,comment:note})).code,503);
});
test('pinned Waline core really creates a moderated comment with authenticated stable user_id',async()=>{
 const {createWalineCore}=require('./node_modules/@waline/vercel/node_modules/@waline/core');
 const record=[];
 const model={select:async()=>[],count:async()=>0,add:async data=>({...data,objectId:'73'}),update:async()=>[],delete:async()=>{}};
 const models={Comment:{...model,add:async data=>{record.push(data);return {...data,objectId:'73'}}},Users:model,Counter:model};
 const core=createWalineCore({models,config:{audit:true,disableRegion:true,disableUserAgent:true,forceLogin:true},services:{markdown:{render:async input=>input}},logger:{debug(){},warn(){},error(){}}});
 const current={objectId:'9',email:'placeholder@passport.invalid',display_name:'Island Friend',type:'guest',avatar:'/assets/island-passport/avatars/fox.svg'};
 const ctx={headers:{authorization:'Bearer synthetic'},state:{userInfo:current},origin:'http://127.0.0.1:18800',serverUrl:'http://127.0.0.1:18800'};
 const created=await core.comment.create({url:note.path,comment:note.comment,nick:current.display_name,mail:'pseudo@passport.invalid',link:'https://example.com'},ctx);
 assert.equal(record[0].user_id,'9');assert.equal(record[0].status,'waiting');assert.equal(record[0].nick,'Island Friend');assert.equal(created.objectId,'73');
 await assert.rejects(()=>core.comment.create({url:note.path,comment:note.comment},{headers:{},state:{}}),e=>e.status===401);
});
