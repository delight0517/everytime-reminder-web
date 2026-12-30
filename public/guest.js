(function(){
 const KEY='chaengyeojwo_travel_web_v2';
 async function api(path,method='GET',body){
  const r=await fetch('/api/bluecloud/'+path,{method,credentials:'same-origin',cache:'no-store',...(body===undefined?{}:{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})});
  const j=await r.json();if(!r.ok){const e=Error(j.error||'요청 실패');e.status=r.status;throw e}return j;
 }
 let promise;
 async function ensure(){
  if(!promise)promise=(async()=>{try{return (await api('me')).user}catch(e){if(e.status!==401)throw e;return (await api('guest','POST',{})).user}})().catch(e=>{promise=null;throw e});
  return promise;
 }
 window.BlueCloudGuest={ensure,api};
 // Only the top-level app owns synchronization. The checklist can also run standalone.
 if(window.top!==window.self)return;
 let user,version=0,ready=false,busy=false,dirty=false,timer;
 const signal=m=>window.dispatchEvent(new CustomEvent('bluecloud-status',{detail:m}));
 async function flush(){
  if(!ready||!user||user.kind!=='guest')return;
  if(busy){dirty=true;return}
  const raw=localStorage.getItem(KEY);if(!raw)return;
  busy=true;
  try{const r=await api('state','PUT',{state:JSON.parse(raw),version});version=r.version;localStorage.setItem('bc-guest-version:'+user.id,String(version));signal('임시 계정에 저장했어요.')}
  catch(e){ready=false;signal(e.status===409?'클라우드와 기기 목록이 달라 자동 저장을 멈췄어요. 블루클라우드에서 확인하세요.':'자동 저장에 실패했어요. 블루클라우드에서 확인하세요.')}
  finally{busy=false;if(dirty){dirty=false;queue()}}
 }
 function queue(){clearTimeout(timer);timer=setTimeout(flush,800)}
 async function start(){
  try{
   user=await ensure();signal(user.kind==='guest'?'임시 계정 '+user.id.slice(0,8)+' · 30일 미사용 시 삭제됩니다.':'Google 계정 연결됨');
   if(user.kind!=='guest')return;
   const remote=await api('state'),raw=localStorage.getItem(KEY);
   version=remote.version;
   const known=localStorage.getItem('bc-guest-version:'+user.id);
   if(remote.state&&!raw){localStorage.setItem(KEY,JSON.stringify(remote.state));localStorage.setItem('bc-guest-version:'+user.id,String(version));window.dispatchEvent(new Event('bluecloud-restored'))}
   else if(remote.state&&raw&&JSON.stringify(remote.state)!==JSON.stringify(JSON.parse(raw))&&known!==String(version)){
    signal('기기와 클라우드 목록이 달라요. 블루클라우드에서 저장 또는 불러오기를 선택하세요.');return;
   }
   ready=true;if(raw&&!remote.state)queue();
   if(!raw&&!remote.state)window.dispatchEvent(new Event('bluecloud-initialize-packing'));
  }catch{signal('임시 계정 연결이 지연되어 기기에 저장합니다.')}
 }
 window.addEventListener('storage',e=>{if(e.key===KEY)queue()});
 window.addEventListener('packing-state-saved',queue);
 window.addEventListener('message',e=>{if(e.origin===location.origin&&e.data?.type==='packing-state-saved')queue()});
 start();
})();
