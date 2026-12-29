'use strict';
const assert = require('node:assert/strict');
const { classifyExchangeFailure } = require('./oauth.cjs');
(async()=>{
const json=(value,status=500)=>new Response(JSON.stringify(value),{status});
const marker='PRIVATE-CODE-AND-ACCOUNT-MARKER';
assert.deepEqual(await classifyExchangeFailure(json({errno:500,message:'400 - '+JSON.stringify({error:'invalid_grant',error_description:marker})})),{status:500,shape:'broker_error',oauthError:'invalid_grant',upstreamStatus:400});
assert.deepEqual(await classifyExchangeFailure(json({error:'invalid_client',token:marker},401)),{status:401,shape:'oauth_error',oauthError:'invalid_client',upstreamStatus:0});
assert.deepEqual(await classifyExchangeFailure(json({errno:429,message:marker},429)),{status:429,shape:'broker_error',oauthError:'unknown',upstreamStatus:0});
assert.deepEqual(await classifyExchangeFailure(new Response('<html>'+marker+'</html>',{status:502})),{status:502,shape:'non_json',oauthError:'unknown',upstreamStatus:0});
assert.deepEqual(await classifyExchangeFailure(json({error:marker,password:marker},200)),{status:200,shape:'oauth_error',oauthError:'unknown',upstreamStatus:0});
assert.deepEqual(await classifyExchangeFailure(json({errno:500,message:'401 - '+JSON.stringify({title:'Unauthorized',detail:marker})})),{status:500,shape:'broker_error',oauthError:'unknown',upstreamStatus:401});
assert.deepEqual(await classifyExchangeFailure(json({errno:500,message:'401 - '+marker})),{status:500,shape:'broker_error',oauthError:'unknown',upstreamStatus:401});
assert.ok(!JSON.stringify(await classifyExchangeFailure(json({errno:500,message:marker}))).includes(marker));
console.log('PASS fixed-size exchange classification only, broker status, nested OAuth error, hostile payload and non-JSON');
})().catch(e=>{console.error(e.message);process.exitCode=1});
