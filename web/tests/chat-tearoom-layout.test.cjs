const assert = require('node:assert/strict');
const {test} = require('node:test');
const {readFileSync, existsSync} = require('node:fs');
const path = require('node:path');
const chat = path.resolve(__dirname, '../src/components/chat');
const app = readFileSync(path.join(chat, 'ChatApp.tsx'), 'utf8');
const route = readFileSync(path.resolve(__dirname,'../src/pages/chat/index.astro'),'utf8');
test('island room has profile above navigation, and announcements inside the left scrolling rail', () => {
 const left = app.slice(app.indexOf('<aside className={"ec-room-panel"'), app.indexOf('ec-resizer-left'));
 assert.ok(left.indexOf('ec-left-footer') > 0);
 assert.ok(left.indexOf('ec-left-footer') < left.indexOf('ec-room-navigation'));
 assert.ok(left.includes('ec-left-members'));
 assert.ok(left.indexOf('ec-left-announcement') > left.indexOf('ec-left-members'));
 assert.ok(left.includes('openIdentity') && left.includes('logoutIdentity'));
});
test('standalone chat route imports a scoped skin, preserving composer flow and independent scroll', () => {
 assert.ok(route.includes('chat-island-tearoom.css'));
 const css = path.join(chat,'chat-island-tearoom.css');
 assert.ok(existsSync(css));
 const styles = readFileSync(css,'utf8');
 assert.match(styles,/\.ec-rooms\s*\{[^}]*overflow-y:\s*auto/);
 assert.match(styles,/\.ec-inspector-content\s*\{[^}]*overflow-y:\s*auto/);
 assert.match(styles,/\.ec-composer-area\s*\{[^}]*flex:\s*none/);
 assert.match(styles,/@media\s*\(max-width:\s*767px\)/);
 assert.match(styles,/prefers-reduced-motion/);
});
