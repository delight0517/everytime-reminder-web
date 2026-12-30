(function(){
 if(window.top!==window.self)return;
 const KEY='chaengyeojwo_travel_web_v2',PREF='bluecloud-itinerary-prefs',MARK='bluecloud-itinerary-shown';
 const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n};
 const today=(d=new Date())=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
 const read=(k,f)=>{try{return JSON.parse(localStorage.getItem(k))??f}catch{return f}};
 const write=(k,v)=>localStorage.setItem(k,JSON.stringify(v));
 const css=el('style');css.textContent=`
 #itinerary,.it-root{font:15px/1.45 system-ui,sans-serif;color:#172554;background:#eff6ff;border:1px solid #bfdbfe;border-radius:12px;margin:6px 10px;padding:8px 12px;flex-shrink:0}
 .it-root summary,#itinerary summary{cursor:pointer;font-weight:700}
 .it-root button,#itinerary button,#it-dialog button{font:inherit;cursor:pointer;border:0;border-radius:8px;padding:7px 10px;background:#dbeafe;color:#172554;margin:3px}
 .it-card{border-top:1px solid #bfdbfe;padding:8px 0}.it-card p{margin:4px 0}.it-small{font-size:13px;color:#475569}
 #it-dialog{border:1px solid #93c5fd;border-radius:18px;padding:20px;width:min(92vw,440px);max-height:85vh;overflow:auto;color:#172554;background:#fff;font:16px/1.5 system-ui,sans-serif}
 #it-dialog::backdrop{background:#0f172a99}#it-dialog h2{font-size:21px;margin:0}#it-dialog label,.it-card label{display:block;padding:6px 0}#it-dialog input[type=checkbox],.it-card input[type=checkbox]{width:19px;height:19px;vertical-align:middle;margin-right:8px}
 `;document.head.append(css);
 let root=document.getElementById('itinerary');if(!root){root=el('div');root.className='it-root';document.body.prepend(root)}
 const details=el('details'),summary=el('summary','🧳 여행 일정 · 준비물 펼치기'),content=el('div');details.append(summary,content);root.append(details);
 const controls=el('div'),date=el('input');date.type='date';date.value=today();date.setAttribute('aria-label','조회할 날짜');
 const auto=el('input');auto.type='checkbox';auto.checked=read(PREF,{enabled:true}).enabled!==false;
 const label=el('label');label.append(auto,document.createTextNode(' 출발 15분 전 팝업'));
 const note=el('p','날짜와 시간이 있는 일정은 앱을 열어 두면 자동으로 펼쳐집니다. 닫힌 동안에는 팝업이 뜨지 않아요.');note.className='it-small';
 controls.append(date,label,note);const cards=el('div');content.append(controls,cards);
 const dialog=el('dialog');dialog.id='it-dialog';dialog.setAttribute('aria-label','여행 준비물 확인');document.body.append(dialog);
 let active=null;
 const get=()=>read(KEY,{items:[],schedules:[]});
 function save(state){
  write(KEY,state);window.dispatchEvent(new Event('packing-state-saved'));
  if(window.parent!==window)window.parent.postMessage({type:'packing-state-saved'},location.origin);
  const frame=document.getElementById('packing');if(frame)frame.contentWindow.postMessage({type:'packing-reload'},location.origin);
  else window.postMessage({type:'packing-reload'},location.origin);
 }
 function names(s,state){return [...new Set([...(Array.isArray(s.items)?s.items:[]),...(state.items||[]).filter(i=>i.scheduleId===s.id).map(i=>i.name)].filter(n=>typeof n==='string'))]}
 function checked(name,state){const matches=(state.items||[]).filter(i=>i.name===name);return matches.length>0&&matches.every(i=>i.checked)}
 function checkRow(name,state,refresh){
  const l=el('label'),c=el('input');c.type='checkbox';c.checked=checked(name,state);
  c.onchange=()=>{const latest=get();let found=false;for(const i of latest.items||[])if(i.name===name){i.checked=c.checked;found=true}if(!found){latest.items??=[];latest.items.push({id:crypto.randomUUID(),name,category:'schedule',priority:'normal',checked:c.checked})}save(latest);refresh()};
  l.append(c,document.createTextNode(name));return l;
 }
 function schedules(state){return (state.schedules||[]).filter(s=>s&&s.id&&s.title).sort((a,b)=>String(a.time||'').localeCompare(String(b.time||'')))}
 function show(s){
  if(dialog.open)return;active=s.id;renderDialog(s);dialog.showModal();
 }
 function renderDialog(s){
  const state=get();s=(state.schedules||[]).find(x=>x.id===s.id)||s;dialog.replaceChildren();
  dialog.append(el('h2',s.title),el('p',(s.date||'날짜 미정')+' · '+(s.time||'시간 미정')),el('p','출발 전 준비물을 확인하세요.'));
  for(const n of names(s,state))dialog.append(checkRow(n,state,()=>{renderDialog(s);render()}));
  const later=el('button','5분 뒤 다시 보기');later.onclick=()=>{const marks=read(MARK,{});marks[today()+':'+s.id]=Date.now()+300000;write(MARK,marks);dialog.close()};
  const close=el('button','닫기');close.onclick=()=>dialog.close();dialog.append(later,close);
 }
 function render(){
  const state=get();cards.replaceChildren();const selected=date.value;
  const list=schedules(state).filter(s=>!s.date||s.date===selected);
  if(!list.length)cards.append(el('p','이 날짜에 등록된 일정이 없어요.'));
  for(const s of list){
   const card=el('div');card.className='it-card';
   card.append(el('strong',(s.time||'시간 미정')+' · '+s.title),el('p',s.date||'날짜 미정 · 자동 팝업 제외'));
   const open=el('button','준비물 보기');open.onclick=()=>show(s);card.append(open);
   const edit=el('button','날짜·시간 설정');const form=el('form');form.hidden=true;
   const d=el('input'),t=el('input');d.type='date';d.required=true;d.value=s.date||selected;t.type='time';t.required=true;t.value=/^\d\d:\d\d$/.test(s.time||'')?s.time:'08:30';
   d.setAttribute('aria-label','일정 날짜');t.setAttribute('aria-label','일정 시간');
   const saveBtn=el('button','저장');form.append(d,t,saveBtn);edit.onclick=()=>{form.hidden=!form.hidden};
   form.onsubmit=e=>{e.preventDefault();const latest=get(),item=(latest.schedules||[]).find(x=>x.id===s.id);if(item){item.date=d.value;item.time=t.value;save(latest);render()}};
   card.append(edit,form);const inner=el('details');inner.append(el('summary','준비물 목록'));
   for(const n of names(s,state))inner.append(checkRow(n,state,render));card.append(inner);cards.append(card);
  }
  const add=el('a','새 여행 일정 추가');add.href='./chaengyeojwo.html#schedule';cards.append(add);
 }
 function tick(){
  if(!auto.checked||document.hidden||dialog.open)return;
  const now=Date.now(),marks=read(MARK,{});let changed=false;
  for(const s of schedules(get())){
   if(!/^\d{4}-\d{2}-\d{2}$/.test(s.date||'')||!/^\d{2}:\d{2}$/.test(s.time||''))continue;
   const at=new Date(s.date+'T'+s.time).getTime(),key=s.date+':'+s.id;
   if(!Number.isFinite(at)||now<at-900000||now>at+3600000)continue;
   if(marks[key]===true||typeof marks[key]==='number'&&marks[key]>now)continue;
   marks[key]=true;changed=true;write(MARK,marks);show(s);break;
  }
  if(changed){for(const k of Object.keys(marks))if(k.slice(0,10)<today(new Date(now-7*86400000)))delete marks[k];write(MARK,marks)}
 }
 dialog.addEventListener('close',()=>{if(active){const marks=read(MARK,{}),s=(get().schedules||[]).find(x=>x.id===active);if(s&&marks[s.date+':'+s.id]!==true){/* snooze already recorded */}active=null}});
 date.onchange=render;auto.onchange=()=>{write(PREF,{enabled:auto.checked});tick()};
 window.addEventListener('storage',e=>{if(e.key===KEY)render()});
 window.addEventListener('packing-state-saved',render);window.addEventListener('bluecloud-restored',render);
 window.addEventListener('message',e=>{if(e.origin===location.origin&&e.data?.type==='packing-state-saved')render()});
 document.addEventListener('visibilitychange',tick);setInterval(tick,15000);render();tick();
})();
