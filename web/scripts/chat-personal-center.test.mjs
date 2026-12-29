import assert from "node:assert/strict";
import {test} from "node:test";

import {readFileSync} from "node:fs";
const read=(name)=>readFileSync(new URL("../src/components/chat/"+name,import.meta.url),"utf8");
test("auth and personal center have distinct layouts and preserve supported settings",()=>{
 assert.match(read("ChatAuthModal.tsx"),/ec-auth-dialog/);
 assert.match(read("ChatWalineLogin.tsx"),/open\("tab"\)/);
 assert.match(read("ChatPersonalCenter.tsx"),/ec-personal-grid/);
 assert.match(read("ChatPersonalCenter.tsx"),/ChatDeviceSettings/);
 assert.match(read("ChatApp.tsx"),/modal==="personal"[^\n]*ChatPersonalCenter/);
});
