import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
const require=createRequire(import.meta.url),ts=require('typescript');
const code=ts.transpileModule(readFileSync(new URL('../src/components/chat/chat-api.ts',import.meta.url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
const exports={};new Function('require','exports',code)(id=>id==='./chat-member-session'?{}:require(id),exports);
test('chat renderer accepts only canonical official public QQ avatars, never plaintext, numeric QQ id or capability query',()=>{
 const openId='ABCDEF0123456789ABCDEF0123456789';
 for(const value of ['https://q.qlogo.cn/qqapp/123456/'+openId+'/100','https://qzapp.qlogo.cn/qzapp/123456/'+openId+'/30','https://qzapp.qlogo.cn/qzapp/123456/'+openId+'/100','https://thirdqq.qlogo.cn/g?b=sdk&k=fixtureOpaqueAvatar1234&s=100&t=1234567890'])assert.equal(exports.safeAvatarURL(value),value);
 for(const value of ['http://q.qlogo.cn/qqapp/123456/'+openId+'/100','http://qzapp.qlogo.cn/qzapp/123456/'+openId+'/100','https://q.qlogo.cn/qqapp/123456/1234567890/100','https://qzapp.qlogo.cn/qzapp/123456/12345678901234567890123456789012/100','https://q.qlogo.cn/g?b=oidb&k=1234567890&s=100','https://q.qlogo.cn/g?b=qq&nk=1234567890&s=100','https://qzapp.qlogo.cn/qzapp/123456/'+openId+'/100?access_token=synthetic','https://qzapp.qlogo.cn.evil.test/qzapp/123456/'+openId+'/100'])assert.equal(exports.safeAvatarURL(value),undefined);
 assert.equal(exports.safeAvatarURL('https://lh3.googleusercontent.com/a/fixture=s96-c'),'https://lh3.googleusercontent.com/a/fixture=s96-c');
 assert.equal(exports.safeAvatarURL('https://avatars.githubusercontent.com/u/123?v=4'),'https://avatars.githubusercontent.com/u/123?v=4');
});

test('QQ three-segment CDN profile image also works in Island Passport and chat',()=>{
 const value='https://thirdqq.qlogo.cn/FixtureRealm01/OpaqueAvatarKey0123456789/100';
 const island={};const islandCode=ts.transpileModule(readFileSync(new URL('../src/components/island-passport/island-avatar.ts',import.meta.url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;new Function('require','exports',islandCode)(require,island);
 assert.equal(exports.safeAvatarURL(value),value);assert.equal(island.safeIslandAvatarURL(value,'provider'),value);assert.equal(island.safeIslandAvatarURL(value,'upload'),undefined);
 for(const bad of [value+'?token=secret',value+'#secret',value.replace('FixtureRealm01','123456789'),value.replace('OpaqueAvatarKey0123456789','123456789'),value.replace('thirdqq.qlogo.cn','thirdqq.qlogo.cn.evil.invalid'),value.replace('FixtureRealm01','..'),value.replace('https:','http:')]){assert.equal(exports.safeAvatarURL(bad),undefined);assert.equal(island.safeIslandAvatarURL(bad,'provider'),undefined)}
});