import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import vm from 'node:vm';

const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
function section(start,end){const a=html.indexOf(start),b=html.indexOf(end,a+start.length);assert(a>=0&&b>a,start);return html.slice(a,b)}
const turn=()=>new Promise(resolve=>setImmediate(resolve));
const defer=()=>{let resolve;const promise=new Promise(done=>resolve=done);return {promise,resolve}};
function client(overrides={}){
 const timers=new Map(),requests=[],values=new Map(),notices=[],nodes=new Map();let next=0;
 const p={nick:'Local',uid:'device-A',avc:'#123456',deco:'none',nst:'none',badge:'none',bio:'',banner:'color',acct:{name:'same-display',uid:'account-A',token:'synthetic-A'},...overrides};
 const storage={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,String(v))};
 const context=vm.createContext({p,structuredClone,Date,JSON,Set,Object,console,
  window:{},chatBootToken:Promise.resolve(),findChatToken:async()=>{},selectChatAccount:async()=>true,bindChatUid:()=>{},chatStoragePrefix:"fp-chat:",guestChoice:0,fa:null,Rd:'',me:['none','neon','stars','rainbow','nyice','nyballs'].map(id=>[id,id]),ye:['none','black','nypine'].map(id=>[id,id]),c:[{k:'ny27'}],fe:()=>true,
  q:{},P:(field,id)=>['stars','rainbow','ny27'].includes(id),R:()=>300,j:()=>false,Ma:()=>false,b:()=>true,
  qa:key=>(p.owned||[]).includes(key),confirm:()=>{throw Error('unexpected purchase')},ga(){},
  by:(path,data,token,method)=>{const request={path,data,token,method,...defer()};requests.push(request);return request.promise},
  setTimeout:(fn,delay)=>{const id=++next;timers.set(id,{fn,delay});return id},clearTimeout:id=>timers.delete(id),
  e:id=>{if(!nodes.has(id))nodes.set(id,{value:'',classList:{},querySelector:()=>null});return nodes.get(id)},
  g:()=>context.Iy(),yy(){},Ud(){},Ue(){},Ve(){},X:x=>x,ee:x=>x,ie:x=>notices.push(x),localStorage:storage,location:{reload(){context.reloads++}},reloads:0,
  ce:x=>x,Ap:()=>'',Lp:()=>['',''],Up:[],Cp:()=>p.acct?.name||'_',pa:()=>p.acct?.token,
 });
 vm.runInContext('const '+section('My=()=>',';// Account-local state')+';'+
  section('var F={deco:','const O=')+'\n'+
  section('function Y(e,t)','const z=')+'\n'+
  section('function enforceCalendarEquipment(){','function Ue(){')+'\n'+
  section('// Account-local state','function Ly()')+'\n'+
  section('function yy(){','async function by(')+'\n'+
  section('function Ep(){','function Ap(')+'\n'+
  section('function _d(','e("o-rpass").value=')+'\n'+
  section('async function restoreNativeState(){','restoreNativeState();var Vd=')+'\n'+
  section('async function ha(e,t)','const ga=')+'\n'+
  section('function ma(e)','async function ha(')+'\n'+
  'const '+section('Sp=[',',Mp=')+';\n'+
  'const $p="";'+section('function winterSeason(','function Dp()'),context);
 const run=expr=>vm.runInContext(expr,context);
 const tick=async()=>{const entry=[...timers].find(([,v])=>v.delay===800);assert(entry,'save timer');timers.delete(entry[0]);entry[1].fn();await turn()};
 return {p,context,run,requests,timers,values,storage,notices,tick};
}
test('delayed /me restores the server frame but preserves a newer local bio edit',async()=>{
 const c=client();const read=c.context.Uy();c.p.bio='Edited while loading';
 c.requests[0].resolve({ok:true,profile:{deco:'neon',bio:'Older server bio'}});await read;
 assert.equal(c.p.deco,'neon');assert.equal(c.p.bio,'Edited while loading');
 await c.tick();assert.equal(c.requests[1].data.profile.deco,'neon');assert.equal(c.requests[1].data.profile.bio,c.p.bio);
});
test('a late /me cannot mutate a newly selected account or clear its token',async()=>{
 const c=client();const old=c.context.Uy();await c.context.Ty({name:'same-display',uid:'account-B',token:'synthetic-B',profile:{deco:'neon'}},false);
 c.requests[0].resolve({error:'auth'});await old;
 assert.equal(c.p.acct.token,'synthetic-B');assert.equal(c.p.deco,'neon');
});
test('changing a frame schedules an authenticated save without requiring a call',async()=>{
 const c=client();await c.context.Ty({...c.p.acct,profile:{deco:'none'}},false);c.p.deco='neon';c.context.g();
 await c.tick();assert.equal(c.requests[0].path,'/profile');assert.equal(c.requests[0].method,'PUT');assert.equal(c.requests[0].data.profile.deco,'neon');
});
test('profile writes are serialized and a later selection is sent after the first response',async()=>{
 const c=client();await c.context.Ty(c.p.acct,false);c.p.deco='neon';c.context.g();await c.tick();
 c.p.bio='Second edit';c.context.g();assert.equal(c.requests.length,1);
 c.requests[0].resolve({ok:true});await turn();await c.tick();
 assert.equal(c.requests[1].data.profile.bio,'Second edit');
});
test('/me does not race a queued profile write',async()=>{
 const c=client();await c.context.Ty(c.p.acct,false);c.p.deco='neon';c.context.g();await c.context.Uy();
 assert.equal(c.requests.length,0);await c.tick();assert.equal(c.requests[0].path,'/profile');
});
test('a failed save remains pending and is retried on the next local save',async()=>{
 const c=client();await c.context.Ty(c.p.acct,false);c.p.deco='neon';c.context.g();await c.tick();
 c.requests[0].resolve({error:'net'});await turn();assert.equal(c.run('Fy'),true);
 c.context.g();await c.tick();assert.equal(c.requests[1].data.profile.deco,'neon');
});
test('old profile-save auth errors cannot invalidate another account',async()=>{
 const c=client();await c.context.Ty(c.p.acct,false);c.p.deco='neon';c.context.g();await c.tick();
 await c.context.Ty({name:'other',uid:'account-B',token:'synthetic-B'},false);
 c.requests[0].resolve({error:'auth'});await turn();assert.equal(c.p.acct.token,'synthetic-B');
});
test('account identity never replaces the local sender identity',async()=>{
 const c=client();const request=c.context.Uy();c.requests[0].resolve({ok:true,uid:'account-A',profile:{deco:'neon'}});await request;
 assert.equal(c.p.uid,'device-A');assert.equal(c.p.acct.uid,'account-A');
});
test('identical display names with different server IDs retain separate inventories',async()=>{
 const c=client({owned:['deco:nyice'],adv:{y:2026,a:{'same-display':[9]}}});
 await c.context.Ty({name:'same-display',uid:'account-B',token:'synthetic-B',profile:{deco:'nyice'}},false);
 assert.equal(c.p.deco,'none');assert.equal(c.p.owned,undefined);
 await c.context.Ty({name:'same-display',uid:'account-A',token:'synthetic-A',profile:{deco:'nyice'}},false);
 assert.equal(c.p.deco,'nyice');assert.deepEqual(c.p.owned,['deco:nyice']);assert.equal(c.p.adv.a['same-display'][0],9);
});
test('logout-style clearing retains earned rewards in the account cache',async()=>{
 const c=client({owned:['deco:nyice'],adv:{y:2026,a:{'same-display':[9]}}});
 c.context.cancelProfileSync();c.context.stashAccount();c.context.clearAccountState();delete c.p.acct;
 assert.equal(c.p.owned,undefined);
 await c.context.Ty({name:'same-display',uid:'account-A',token:'new-synthetic',profile:{deco:'nyice'}},false);
 assert.equal(c.p.deco,'nyice');assert.equal(c.p.adv.a['same-display'][0],9);
});
test('PLUS and a free-item classification do not unlock calendar name styles or frames',()=>{
 const c=client();assert.equal(c.run('U("nst","nypine")'),false);assert.equal(c.run('Y("deco","nyice")'),false);
 c.p.owned=['nst:nypine','deco:nyice'];assert.equal(c.run('U("nst","nypine")'),true);assert.equal(c.run('Y("deco","nyice")'),true);
});
test('calendar-only selection never offers a zero-price store purchase',()=>{
 const c=client();assert.equal(c.run('N("deco","nyice")'),false);assert.equal(c.requests.length,0);
});
test('all cosmetic rewards in the actual calendar table use the ownership gate',()=>{
 const c=client();assert.equal(c.run('Sp.slice(1).filter(([kind])=>["deco","nst","badge","banner"].includes(kind)).every(([kind,id])=>I(kind,id))'),true);
});
test('restore rejects unearned equipped rewards while retaining earned and purchased rewards',()=>{
 const c=client({owned:['deco:stars','banner:ny27']});
 c.context.applyAccountProfile({deco:'stars',banner:'ny27',nst:'nypine'});
 assert.equal(c.p.deco,'stars');assert.equal(c.p.banner,'ny27');assert.equal(c.p.nst,'none');
 assert.deepEqual(c.p.owned,['deco:stars','banner:ny27']);
});
test('opening a new calendar season archives earlier claims',()=>{
 const c=client({adv:{y:2020,a:{'same-display':[1,9]}}});c.context.Ep();
 assert.equal(c.p.advHistory[2020].a['same-display'][1],9);
});
test('late wallet response cannot grant rewards to a switched account',async()=>{
 const c=client();c.context.ma=()=>{throw Error('old wallet applied')};
 const request=c.context.ha('/w',{});await c.context.Ty({name:'other',uid:'account-B',token:'synthetic-B'},false);
 c.requests[0].resolve({ok:true,w:{o:['deco:nyice']}});assert.equal((await request).error,'session');
 assert.equal(c.p.owned,undefined);
});
test('wallet requests use explicit account UID while preserving device UID',async()=>{
 const c=client();const request=c.context.ha('/w',{});assert.equal(c.requests[0].data.uid,'account-A');
 c.requests[0].resolve({error:'net'});await request;assert.equal(c.p.uid,'device-A');
});
test('desktop backup fills missing history without overwriting local history or account settings',async()=>{
 const c=client();c.storage.setItem('fedophone-settings','current-settings');c.storage.setItem('fp-hist-room','current-history');
 c.context.window.fedoDesktop={stateGet:async()=>({t:100,kv:{'fedophone-settings':'old-settings','fp-hist-room':'old-history','fp-hist-missing':'archived-history'}})};
 await c.context.restoreNativeState();assert.equal(c.storage.getItem('fedophone-settings'),'current-settings');assert.equal(c.storage.getItem('fp-hist-room'),'current-history');assert.equal(c.storage.getItem('fp-hist-missing'),'archived-history');assert.equal(c.context.reloads,1);
});
test('delayed native restore cannot overwrite a concurrent login',async()=>{
 const c=client();const response=defer();c.context.window.fedoDesktop={stateGet:()=>response.promise};
 const restoring=c.context.restoreNativeState();c.storage.setItem('fedophone-settings','new-login');
 response.resolve({t:100,kv:{'fedophone-settings':'old-login'}});await restoring;
 assert.equal(c.storage.getItem('fedophone-settings'),'new-login');assert.equal(c.context.reloads,0);
});
test('an explicit server UID mismatch prevents profile application',async()=>{
 const c=client();const read=c.context.Uy();c.requests[0].resolve({ok:true,uid:'account-B',profile:{deco:'neon'}});await read;
 assert.equal(c.p.deco,'none');assert.equal(c.p.acct.uid,'account-A');assert.equal(c.run('profileSyncReady'),false);
});
test('wallet refresh retains already earned calendar cosmetics if a response omits them',()=>{
 const c=client({owned:['deco:nyice','nst:nypine','banner:ny27']});c.context.ma({w:{c:0,o:[]}});
 assert.deepEqual(Array.from(c.p.owned),['deco:nyice','nst:nypine','banner:ny27']);
});
test('a late desktop vault cannot replace a newer login',async()=>{
 const c=client({acct:null});const response=defer();c.context.window.fedoDesktop={vaultGet:()=>response.promise};
 const restoring=c.context.vy();await c.context.Ty({name:'other',uid:'account-B',token:'synthetic-B'},false);
 response.resolve({acct:{name:'older',token:'synthetic-old'},uid:'older-device'});
 assert.equal(await restoring,false);assert.equal(c.p.acct.uid,'account-B');assert.equal(c.p.uid,'device-A');
});
test('desktop vault restores the saved equipment and earnings while preserving the device UID',async()=>{
 const c=client({acct:null});c.context.window.fedoDesktop={vaultGet:async()=>({acct:{name:'same-display',uid:'account-A',token:'synthetic-A'},uid:'older-device',state:{owned:['deco:nyice'],profile:{deco:'nyice'}}})};
 assert.equal(await c.context.vy(),true);assert.equal(c.p.deco,'nyice');assert.equal(c.p.uid,'device-A');
});
function calendar(date){
 const c=client();const RealDate=Date;
 c.context.Date=class extends RealDate{constructor(...args){super(...(args.length?args:date))}};
 const view={innerHTML:'',querySelector:()=>null};c.context.qp(view);
 return {...c,view,click:day=>view.onclick({target:{closest:()=>({dataset:{d:String(day)}})}})};
}
test('calendar UI boundaries run from December 1 through January 1 inclusive',()=>{
 for(const [date,unlocked] of [[[2026,10,30,12],0],[[2026,11,1,12],1],[[2026,11,31,12],31],[[2027,0,1,12],32],[[2027,0,2,12],0]]){
  const c=calendar(date);assert.equal((c.view.innerHTML.match(/class="ad[^\"]* can/g)||[]).length,unlocked,String(date));
 }
});
test('calendar uses Moscow midnight, including the final January 1 door',()=>{
 const c=client();
 const day=iso=>c.context.adventSchedule(new Date(iso));
 assert.equal(day('2026-12-03T20:59:59Z').openUntil,3);
 assert.equal(day('2026-12-03T21:00:00Z').openUntil,4);
 assert.equal(day('2026-12-31T20:59:59Z').nextDoor,32);
 assert.equal(day('2026-12-31T20:59:59Z').nextAt-day('2026-12-31T20:59:59Z').now,1000);
 assert.equal(day('2026-12-31T21:00:00Z').openUntil,32);
 assert.equal(day('2027-01-01T21:00:00Z').openUntil,0);
});
test('only the next gift has a live timer and more distant gifts say Soon',()=>{
 const c=calendar([2026,11,4,12]);
 assert.equal((c.view.innerHTML.match(/data-advent-next/g)||[]).length,1);
 assert.match(c.view.innerHTML,/data-d="5"[^>]+>.*?data-advent-next/);
 assert.match(c.view.innerHTML,/data-d="6"[^>]+>.*?Скоро/);
});
test('winter override and Neon Nights sale stop at their separate deadlines',()=>{
 const c=client({theme:5});
 assert.equal(c.context.neonSale(new Date('2026-12-04T12:00:00+03:00')).days,12);
 assert.equal(c.context.neonSale(new Date('2026-12-15T20:59:59Z')).open,true);
 assert.equal(c.context.neonSale(new Date('2026-12-15T21:00:00Z')).open,false);
 assert.equal(c.context.winterSeason(new Date('2027-01-01T20:59:59Z')),true);
 assert.equal(c.context.winterSeason(new Date('2027-01-01T21:00:00Z')),false);
 assert.equal(c.p.theme,5);
});
test('future calendar doors cannot claim through the normal click handler',()=>{
 const c=calendar([2026,11,1,12]);c.context.ya=()=>{throw Error('future claim sent')};c.click(2);
 assert.equal(c.p.adv.a['same-display'].length,0);
});
test('calendar claim is recorded only on success and repeated clicks share one pending request',async()=>{
 const c=calendar([2026,11,1,12]);const result=defer();let count=0;c.context.ya=()=>{count++;return result.promise};
 c.click(1);c.click(1);assert.equal(count,1);assert.equal(c.p.adv.a['same-display'].length,0);
 result.resolve({ok:true,got:['nst','nypine']});await turn();assert.equal(c.p.adv.a['same-display'][0],1);
});
test('failed claims and responses after an account switch do not create earned-day records',async()=>{
 const c=calendar([2026,11,1,12]);let result=defer();c.context.ya=()=>result.promise;
 c.click(1);result.resolve({error:'net'});await turn();assert.equal(c.p.adv.a['same-display'].length,0);
 result=defer();c.click(1);await c.context.Ty({name:'other',uid:'account-B',token:'synthetic-B'},false);
 result.resolve({ok:true,got:['nst','nypine']});await turn();assert.equal(c.p.adv,undefined);
});

test('wallet changes and refreshes are serialized for the same account', async()=>{
 const c=client({coins:450,owned:[]});
 const purchase=c.run('ha("/w/buy",{it:"deco:paws"})');
 const refresh=c.run('ha("/w",{})');
 assert.deepEqual(c.requests.map(item=>item.path),['/w/buy']);
 c.requests[0].resolve({ok:true,w:{c:340,o:['deco:paws']}});
 await purchase;
 await turn();
 assert.deepEqual(c.requests.map(item=>item.path),['/w/buy','/w']);
 c.requests[1].resolve({ok:true,w:{c:340,o:['deco:paws']}});
 await refresh;
 assert.equal(c.p.coins,340);
 assert.deepEqual(Array.from(c.p.owned),['deco:paws']);
});
