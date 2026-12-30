__BLUECLOUD__
const ASSETS = __ASSETS__;
const RULES = __RULES__;
const VERSION = '3.0.0';
const string = {type:'string',maxLength:1000};
const itemSchema = {type:'object',properties:{id:string,name:string,priority:{type:'string',enum:['must','normal']},checked:{type:'boolean'},note:string},required:['name'],additionalProperties:true};
const items = {type:'array',items:itemSchema,maxItems:200};
const tools = [
 {name:'generate_packing_list',description:'일정 문장으로 준비물 추천을 생성합니다. 결과를 웹앱에 JSON으로 가져올 수 있습니다. 서버에는 저장하지 않습니다.',inputSchema:{type:'object',properties:{schedule_text:string,target_time:string},required:['schedule_text'],additionalProperties:false},annotations:{readOnlyHint:true,openWorldHint:false,destructiveHint:false}},
 {name:'get_departure_checklist',description:'사용자가 제공한 체크리스트에서 필수 또는 미완료 항목을 조회합니다.',inputSchema:{type:'object',properties:{items,filter:{type:'string',enum:['todo','must','all']}},required:['items'],additionalProperties:false},annotations:{readOnlyHint:true,openWorldHint:false,destructiveHint:false}},
 {name:'mark_items_packed',description:'제공된 목록에서 지정 항목을 완료 처리한 새 JSON을 반환합니다. 웹앱에는 자동 저장하지 않습니다.',inputSchema:{type:'object',properties:{items,ids:{type:'array',items:string,maxItems:200},mark_all:{type:'boolean'}},required:['items'],additionalProperties:false},annotations:{readOnlyHint:true,openWorldHint:false,destructiveHint:false}},
 {name:'export_reminders_markdown',description:'제공된 체크리스트를 미리알림에 복사하기 쉬운 Markdown으로 변환합니다.',inputSchema:{type:'object',properties:{items,title:string},required:['items'],additionalProperties:false},annotations:{readOnlyHint:true,openWorldHint:false,destructiveHint:false}}
];
function validItems(a){return Array.isArray(a)&&a.length<=200&&a.every(i=>i&&typeof i.name==='string'&&i.name.length<=1000&&(i.id===undefined||typeof i.id==='string')&&(i.note===undefined||typeof i.note==='string'))}
function timeHint(t,fallback){const m=t.match(/(?:^|\D)([01]?\d|2[0-3]):([0-5]\d)(?:\D|$)/);if(m)return m[1].padStart(2,'0')+':'+m[2];const h=t.match(/(\d{1,2})\s*시/);if(h){let n=+h[1];if(n>=1&&n<=6&&/오후|저녁|점심/.test(t))n+=12;if(n<24)return String(n).padStart(2,'0')+':00'}return fallback}
function generate(t,time){const found=new Map(),tags=[];for(const r of RULES){if(new RegExp(r.source,r.flags).test(t)){tags.push(r.tag);for(const i of r.items)if(!found.has(i.name))found.set(i.name,{...i,category:'ai',checked:false})}}
if(!found.size)for(const name of ['휴대용 물티슈 & 쓰레기 봉투','보조배터리 & 충전 케이블','생수 한 병','결제 수단(카드/현금)'])found.set(name,{name,category:'ai',priority:'normal',checked:false,note:'기본 외출 추천'});
return {items:[...found.values()],tags,timeHint:timeHint(t,time||'08:30')}}
function runTool(name,a){if(!a||typeof a!=='object'||Array.isArray(a))throw Error('Invalid arguments');
if(name==='generate_packing_list'){if(typeof a.schedule_text!=='string'||!a.schedule_text.trim()||a.schedule_text.length>1000)throw Error('일정 문장을 입력하세요.');return generate(a.schedule_text,a.target_time)}
if(!validItems(a.items))throw Error('유효한 items 목록이 필요합니다.');
if(name==='get_departure_checklist'){if(a.filter&&!['todo','must','all'].includes(a.filter))throw Error('Invalid filter');return {items:a.items.filter(i=>a.filter==='all'?true:a.filter==='must'?i.priority==='must'&&!i.checked:!i.checked)}}
if(name==='mark_items_packed'){if(a.ids!==undefined&&(!Array.isArray(a.ids)||!a.ids.every(i=>typeof i==='string')))throw Error('Invalid ids');if(!a.mark_all&&(!a.ids||!a.ids.length))throw Error('완료할 ids 또는 mark_all이 필요합니다.');return {items:a.items.map(i=>({...i,checked:i.checked||!!a.mark_all||!!(i.id&&a.ids?.includes(i.id))}))}}
if(name==='export_reminders_markdown')return {markdown:'# '+(typeof a.title==='string'?a.title.slice(0,100):'준비물')+'\n'+a.items.map(i=>'- ['+(i.checked?'x':' ')+'] '+i.name.replace(/[\r\n]/g,' ')).join('\n')};
throw Error('Unknown tool')}
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store','access-control-allow-origin':'*'}});
function rpc(id,result){return json({jsonrpc:'2.0',id,result})}
function err(id,code,message){return json({jsonrpc:'2.0',id:id??null,error:{code,message}})}
async function mcp(req,env,managed=false){
if(req.method==='OPTIONS')return new Response(null,{status:204,headers:{'access-control-allow-origin':'*','access-control-allow-methods':'POST, OPTIONS','access-control-allow-headers':'content-type, mcp-protocol-version, mcp-session-id'}});
if(req.method!=='POST')return json({service:'chaengyeojwo-mcp',version:VERSION,transport:'streamable-http',method:'POST'});
const origin=req.headers.get('origin');if(origin){let o;try{o=new URL(origin)}catch{return json({error:'Invalid origin'},403)}if(o.origin!==new URL(req.url).origin&&!['https://chatgpt.com','https://chat.openai.com'].includes(o.origin))return json({error:'Origin not allowed'},403)}
const raw=await req.text();if(raw.length>250000)return json({error:'Request too large'},413);
let b;try{b=JSON.parse(raw)}catch{return err(null,-32700,'Parse error')}
if(!b||b.jsonrpc!=='2.0'||typeof b.method!=='string')return err(b?.id,-32600,'Invalid request');
if(b.id===undefined)return new Response(null,{status:202,headers:{'access-control-allow-origin':'*'}});
switch(b.method){
case 'server/discover':return rpc(b.id,{supportedVersions:['2026-07-28','2025-11-25','2025-06-18'],capabilities:{tools:{}}});
case 'initialize':return rpc(b.id,{protocolVersion:['2025-11-25','2025-06-18','2025-03-26'].includes(b.params?.protocolVersion)?b.params.protocolVersion:'2025-06-18',capabilities:{tools:{}},serverInfo:{name:'chaengyeojwo',version:VERSION},instructions:'준비물 목록은 요청에 포함된 데이터로만 처리하며 서버에 저장하지 않습니다.'});
case 'ping':return rpc(b.id,{});
case 'tools/list':return rpc(b.id,{tools:managed?[...tools,{name:'dispatch_due_reminders',description:'예약 시간이 지난 알림을 구독한 기기로 발송합니다. 개인 데이터는 반환하지 않습니다. 예약된 운영 작업에 사용합니다.',inputSchema:{type:'object',properties:{},additionalProperties:false},annotations:{readOnlyHint:false,destructiveHint:false,openWorldHint:true}}]:tools});
case 'tools/call':try{const name=b.params?.name;if(managed&&name==='dispatch_due_reminders'){if(!env?.DISPATCH_OWNER_EMAIL||req.headers.get('oai-authenticated-user-email')?.toLowerCase()!==env.DISPATCH_OWNER_EMAIL.toLowerCase())throw Error('Dispatcher authorization required');const value=await bcDispatch(env);return rpc(b.id,{content:[{type:'text',text:JSON.stringify(value)}],structuredContent:value})}if(!tools.some(t=>t.name===name))return err(b.id,-32602,'Unknown tool');const value=runTool(name,b.params?.arguments||{});return rpc(b.id,{content:[{type:'text',text:JSON.stringify(value,null,2)}],structuredContent:value});}catch(e){return rpc(b.id,{isError:true,content:[{type:'text',text:e.message}]})}
default:return err(b.id,-32601,'Method not found');
}}
export default {async fetch(req,env,ctx){const url=new URL(req.url);if(url.pathname==='/mcp'||url.pathname==='/api/mcp')return mcp(req,env,url.pathname==='/mcp');
const bc=await bcRoute(req,env);if(bc)return bc;
if(req.method!=='GET'&&req.method!=='HEAD')return new Response('Method not allowed',{status:405});
const key=url.pathname==='/'?'index.html':url.pathname.slice(1);const asset=ASSETS[key];if(!asset)return new Response('Not found',{status:404});
const bytes=Uint8Array.from(atob(asset.data),c=>c.charCodeAt(0));
return new Response(req.method==='HEAD'?null:bytes,{headers:{'content-type':asset.type,'x-content-type-options':'nosniff','cache-control':key==='sw.js'?'no-cache':'no-cache'}})
}};
