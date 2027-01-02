const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const html=fs.readFileSync('travel.html','utf8'),script=html.match(/<script>([\s\S]*?)<\/script>/)[1];
class E {constructor(){this.value='';this.checked=false;this.children=[];this.textContent=''} append(...x){this.children.push(...x)} replaceChildren(...x){this.children=x} addEventListener(){} scrollIntoView(){} reset(){}}
const els=new Map(); const get=id=>{if(!els.has(id))els.set(id,new E());return els.get(id)};
get('mode').value='transit';get('bags').value='0';get('size').value='small';
const ctx=vm.createContext({document:{getElementById:get,createElement:()=>new E()},localStorage:{getItem:()=>null,removeItem(){},setItem(){}},location:{search:''},URLSearchParams,Date,console,navigator:{}});
vm.runInContext(script,ctx);
const run=s=>vm.runInContext(s,ctx);
run("parseQuestion('부산역으로 가는 길에 부산과학체험관 들를래 캐리어 2개 있어')");
assert.equal(get('end').value,'부산역');assert.equal(get('visit').value,'부산과학체험관');assert.equal(get('bags').value,2);
run('showLinks()');assert.equal(get('storageBlock').hidden,false);
get('budget').value='10000';get('deadline').value='2027-01-02T19:00';
const result=run("assess({arrival:'2027-01-02T18:00',lastEntry:'2027-01-02T17:00',closing:'2027-01-02T18:30',stay:45,cost:12000,storage:'unknown',pickup:15,onward:30,minutes:20,source:'test'})");
for(const issue of ['입장 마감 이후','체류 중 퇴장 마감','예산 초과','보관 미확인','최종 도착 지각 예상'])assert.ok(result.issues.includes(issue),issue);
console.log('Travel syntax, route parsing, luggage links, deadline and budget checks passed');


get('origin').value='앤서라운지';
run("parseQuestion('지금 난 산텀역이야, 센텀역')");
assert.equal(get('origin').value,'센텀역');
run("parseQuestion('지금 현재 위치에서 짐 보관할 곳')");
assert.equal(get('origin').value,'');
run('nearStorage()');
assert.ok(get('storageLinks').children[0].href.includes('near+me'));
run("parseQuestion('지금 부산역에서 짐 맡길 곳')");
assert.equal(get('origin').value,'부산역');
console.log('Current location and stale origin regression checks passed');
