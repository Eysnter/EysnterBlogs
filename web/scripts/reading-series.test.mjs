import assert from 'node:assert/strict';
import * as utils from '../src/utils/series-utils.ts';
assert.equal(typeof utils.publicSeriesMembers,'function');
const data=[
 {id:2,slug:'article-2',title:'B',published:'2026-01-03',series:'known',seriesOrder:2},
 {id:1,slug:'article-1',title:'A',published:'2026-01-02',series:'known',seriesOrder:1},
 {id:3,slug:'article-3',title:'C',published:'2026-01-01',series:'known'},
 {id:4,slug:'article-4',title:'No series',published:'2026-01-01'},
 {id:5,slug:'evil',title:'bad route',published:'2026-01-01',series:'known'},
 {id:6,slug:'article-6',title:'unknown catalog',published:'2026-01-01',series:'unknown'}
];
const members=utils.publicSeriesMembers(data);
assert.equal(members.length,4);
const contexts=utils.buildSeriesContexts({catalog:new Map([['known',{data:{title:'Actual series',status:'ongoing',defaultCategory:''}}]]),posts:members});
assert.equal(contexts.size,3);
const current=contexts.get('article-2');
assert.equal(current.index,2);assert.equal(current.prev.url,'/posts/article-1/');assert.equal(current.next.url,'/posts/article-3/');
console.log('PASS published series ordering and safe URL / missing metadata contracts');
