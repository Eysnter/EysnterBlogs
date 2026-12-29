const assert=require("node:assert/strict");const {test}=require("node:test");const {publicProviderAvatar,mayRefreshProviderAvatar,missingProviderName}=require("./oauth.cjs");
test("strict provider avatar paths only, no token parameters or arbitrary host",()=>{
for(const [provider,url,subject] of [["google","https://lh3.googleusercontent.com/a/synthetic=s96-c","1"],["github","https://avatars.githubusercontent.com/u/123?v=4","123"],["qq","https://thirdqq.qlogo.cn/qqapp/123/abcdef012345/100","1"],["qq","https://q.qlogo.cn/g?b=oidb&k=abcdef012345&s=100","1"],["qq","https://thirdqq.qlogo.cn/g?b=sdk&k=fixtureOpaqueAvatar1234&s=100&t=1234567890","1"]])assert.equal(publicProviderAvatar(provider,url,subject),url);
for(const [provider,url,subject] of [["google","https://lh3.googleusercontent.com/a/x?access_token=x","1"],["github","https://avatars.githubusercontent.com/u/123?v=4","456"],["qq","https://q.qlogo.cn/g?b=qq&nk=123456&s=100","1"],["google","https://lh3.googleusercontent.com.evil.test/a/x","1"],["google","http://lh3.googleusercontent.com/a/x","1"],["google","https://user@lh3.googleusercontent.com/a/x","1"],["google","https://lh3.googleusercontent.com:443/a/x","1"],["qq","https://localhost/qqapp/1/abcdefgh/100","1"],["qq","https://thirdqq.qlogo.cn/g?b=sdk&k=1234567890123456&s=100&t=1234567890","1"],["qq","https://thirdqq.qlogo.cn/g?b=sdk&k=fixtureOpaqueAvatar1234&s=100&t=1234567890&token=x","1"]])assert.equal(publicProviderAvatar(provider,url,subject),null);
});
test("existing avatar refresh requires missing value or provable same account",()=>{
 const newGit="https://avatars.githubusercontent.com/u/123?v=4",oldGit="https://avatars.githubusercontent.com/u/123";
 assert.equal(mayRefreshProviderAvatar("github",null,newGit,"123"),true);
 assert.equal(mayRefreshProviderAvatar("github",oldGit,newGit,"123"),true);
 assert.equal(mayRefreshProviderAvatar("github",newGit,newGit,"123"),false);
 assert.equal(mayRefreshProviderAvatar("github","https://avatars.githubusercontent.com/u/456",newGit,"123"),false);
 assert.equal(mayRefreshProviderAvatar("github","https://custom.example.test/avatar.png",newGit,"123"),false);
 assert.equal(mayRefreshProviderAvatar("google",null,"https://lh3.googleusercontent.com/a/new=s96-c","123"),true);
 assert.equal(mayRefreshProviderAvatar("google","https://lh3.googleusercontent.com/a/opaque=s96-c","https://lh3.googleusercontent.com/a/new=s96-c","123"),false);
 assert.equal(mayRefreshProviderAvatar("qq","https://thirdqq.qlogo.cn/qqapp/123/abcdef012345/100","https://thirdqq.qlogo.cn/qqapp/123/xyzabc012345/100","123"),false);
 assert.equal(mayRefreshProviderAvatar("github",null,null,"123"),false);
 assert.equal(missingProviderName("google","google 用户"),true);
 assert.equal(missingProviderName("google","  "),true);
 assert.equal(missingProviderName("google","Custom Name"),false);
});
test("QQ official HTTP avatar paths upgrade to HTTPS with no untrusted capability leakage",()=>{
 const opaque="ABCDEF0123456789ABCDEF0123456789";
 for(const input of [
  "http://q.qlogo.cn/qqapp/123456/"+opaque+"/100",
  "http://thirdqq.qlogo.cn/qqapp/123456/"+opaque+"/40",
  "http://qzapp.qlogo.cn/qzapp/123456/"+opaque+"/30",
  "http://qzapp.qlogo.cn/qzapp/123456/"+opaque+"/50",
  "https://qzapp.qlogo.cn/qzapp/123456/"+opaque+"/100",
  "http://thirdqq.qlogo.cn/g?b=sdk&k=fixtureOpaqueAvatar1234&s=100&t=1234567890",
  "http://q.qlogo.cn/g?b=oidb&k=abcdef012345&s=100"
 ])assert.equal(publicProviderAvatar("qq",input,"verified-fixture"),input.replace(/^http:/,"https:"));
 for(const input of [
 "http://qq.example.invalid/qqapp/123456/"+opaque+"/100",
 "http://q.qlogo.cn.evil.test/qqapp/123456/"+opaque+"/100",
 "http://q.qlogo.cn@evil.test/qqapp/123456/"+opaque+"/100",
 "http://q.qlogo.cn:80/qqapp/123456/"+opaque+"/100",
 "http://q.qlogo.cn/qqapp/123456/1234567890/100",
 "http://qzapp.qlogo.cn/qzapp/123456/12345678901234567890123456789012/100",
 "http://qzapp.qlogo.cn/qzapp/123456/"+opaque+"/100?access_token=PRIVATE",
 "http://q.qlogo.cn/g?b=qq&nk=1234567890&s=100",
 "http://q.qlogo.cn/g?b=oidb&k=1234567890&s=100",
 "http://qzapp.qlogo.cn/qzapp/123456/"+opaque+"/100#private",
 "http://q.qlogo.cn/qqapp/123456/"+opaque+"/100?redirect=https://evil.test"
 ])assert.equal(publicProviderAvatar("qq",input,"verified-fixture"),null);
 assert.equal(publicProviderAvatar("google","http://lh3.googleusercontent.com/a/opaque=s96-c","123"),null);
 assert.equal(publicProviderAvatar("github","http://avatars.githubusercontent.com/u/123?v=4","123"),null);
});
test("QQ avatar diagnostics classify only bounded categories; raw data, host, path and query are never echoed",()=>{
 const {classifyQQAvatar}=require("./oauth.cjs");
 const valid="http://q.qlogo.cn/qqapp/123456/fixtureOpaqueAvatar1234/100";
 assert.deepEqual(classifyQQAvatar(undefined),{fieldPresence:"missing",hostClass:"none",reason:"missing_avatar"});
 assert.deepEqual(classifyQQAvatar(valid),{fieldPresence:"present",hostClass:"qq_avatar_cdn",pathClass:"qqapp",queryShape:"none",modeClass:"missing",keyClass:"missing",sClass:"missing",tClass:"missing",scheme:"http",reason:"upgraded_http"});
 const secret="http://PRIVATE_USERNAME@private-host.invalid/private-opaque-path?access_token=PRIVATE_TOKEN";
 const records=[classifyQQAvatar(secret),classifyQQAvatar("https://q.qlogo.cn/g?b=qq&nk=1234567890&s=100"),classifyQQAvatar("https://qzapp.qlogo.cn/qzapp/123456/fixtureOpaqueAvatar1234/100"),classifyQQAvatar({secret})];
 for(const d of records){assert.ok(Object.keys(d).every(k=>["fieldPresence","hostClass","reason","pathClass","queryShape","modeClass","keyClass","sClass","tClass","scheme"].includes(k)));assert.doesNotMatch(JSON.stringify(d),/PRIVATE|opaque|private-host|1234567890|qlogo\.cn|\/\//i)}
});

test("QQ unknown avatar path diagnostics expose only segment shapes, never private values",()=>{
 const {classifyQQAvatar}=require("./oauth.cjs");
 const diagnostic=classifyQQAvatar("http://thirdqq.qlogo.cn/qq/123456789/SecretOpaque_123/640/");
 assert.equal(diagnostic.pathShape,"qq/digits/opaque/size/trailing");
 assert.doesNotMatch(JSON.stringify(diagnostic),/SecretOpaque|123456789|thirdqq\.qlogo/);
 assert.equal(classifyQQAvatar("http://q.qlogo.cn/").pathShape,"root");
});
test("authorized QQ CDN three-segment opaque image path is HTTPS-normalized, never permits credentials or raw numeric IDs",()=>{
 const value="http://thirdqq.qlogo.cn/FixtureRealm01/OpaqueAvatarKey0123456789/100";
 assert.equal(publicProviderAvatar("qq",value,"fixture"),value.replace("http:","https:"));
 for(const bad of [value+"?access_token=secret",value+"#secret",value.replace("FixtureRealm01","123456789"),value.replace("OpaqueAvatarKey0123456789","123456789"),value.replace("thirdqq.qlogo.cn","thirdqq.qlogo.cn.evil.invalid"),value.replace("FixtureRealm01",".."),value.replace("FixtureRealm01","%2e%2e")])assert.equal(publicProviderAvatar("qq",bad,"fixture"),null);
});