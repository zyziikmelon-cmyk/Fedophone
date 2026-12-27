import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import vm from 'node:vm';

const fixture = name => process.env.FEDO_BASE
  ? execFileSync('git', ['show', 'HEAD:' + name], {encoding: 'utf8', maxBuffer: 8 << 20})
  : readFileSync(new URL('../' + name, import.meta.url), 'utf8');
const html = fixture('index.html');
const net = fixture('net.html');

function slice(source, start, end) {
  const first = source.indexOf(start);
  const last = source.indexOf(end, first + start.length);
  assert(first >= 0 && last > first, start);
  return source.slice(first, last);
}
const script = source => source.match(/<script>([\s\S]*?)<\/script>/)?.[1] ?? '';
const declare = (code, expression, globals) => vm.runInNewContext(code + ';\n' + expression, globals);
const nextTick = () => new Promise(resolve => setImmediate(resolve));

test('inline application and diagnostic scripts parse', () => {
  new vm.Script(script(html));
  new vm.Script(script(net));
});

test('guest entry is available before any auth request', () => {
  const welcome = slice(html, 'id="w1"', 'id="w2"');
  assert.match(welcome, /<button[^>]*wguest[^>]*>Продолжить без аккаунта<\/button>/);
  assert.doesNotMatch(welcome, /<button[^>]*wguest[^>]*hidden/);
});

test('auth classifies rejected requests, malformed success and stalled bodies', async () => {
  let fetch, timeout;
  const by = declare(slice(html, 'async function by(', 'const wy='), 'by', {
    AbortController, gy: 'https://example.invalid',
    fetch: (...args) => fetch(...args),
    setTimeout: callback => {timeout = callback; return 1},
    clearTimeout: () => {timeout = null}
  });
  fetch = async () => {throw new TypeError('blocked')};
  assert.equal((await by('/login', {})).error, 'net');
  fetch = async () => ({ok: true, json: async () => {throw new SyntaxError('HTML')}});
  assert.equal((await by('/login', {})).error, 'server');
  fetch = async () => ({ok: false, json: async () => ({error:'wrong'})});
  assert.equal((await by('/login', {})).error, 'wrong');
  fetch = async (_url, {signal}) => ({
    ok: true,
    json: () => new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason)))
  });
  const stalled = by('/login', {});
  await nextTick();
  timeout();
  assert.equal((await stalled).error, 'net');
  fetch = async () => ({ok: true, json: async () => ({name:'test', token:'mock'})});
  assert.equal((await by('/login', {})).token, 'mock');
  assert.equal(timeout, null);
});

test('choosing guest prevents an older login response from changing the session', async () => {
  let finish, accepted = false;
  const fields = {lname:{value:'test'},lpass:{value:'mock'},ldone:{},lerr2:{}};
  const globals = {
    qy:false, guestChoice:0, e:id=>fields[id], p:{guest:0}, X:e=>e, Sy:{},
    by:()=>new Promise(resolve=>{finish=resolve}), Ty:()=>{accepted=true}, Ay:()=>{}
  };
  const login = declare(slice(html, 'async function Py(', 'async function Ry('), 'Py', globals);
  const pending = login();
  globals.guestChoice++;
  globals.p.guest=1;
  finish({name:'test',token:'mock'});
  await pending;
  assert.equal(accepted,false);
  assert.equal(globals.p.guest,1);
  assert.equal(fields.ldone.disabled,false);
});

test('MQTT clean-session reconnect subscribes to chat history again', () => {
  const subscriptions = [];
  class Socket {
    readyState = 1;
    send(packet) {subscriptions.push(packet)}
    close() {}
  }
  const Transport = declare(slice(html, 'class ur', 'function fr('), 'ur', {
    WebSocket: Socket, setTimeout: () => 1,
    cr: 80_000, tr: 'presence',
    Xi: text => [0,text.length,...Buffer.from(text)],
    er: (_kind, payload) => Buffer.from(payload).toString()
  });
  const transport = new Transport({u:'wss://example.invalid'}, () => {}, () => {});
  transport.setTopic('room');
  transport.handle(0x20, [0,0]);
  transport.ok = false;
  transport.open();
  transport.handle(0x20, [0,0]);
  assert.equal(subscriptions.length, 2);
  assert(subscriptions.every(packet => packet.includes('room/b')));
});

test('offline chat saves locally and explains the loss of connection', () => {
  const saved = [], notices = [];
  const send = declare(slice(html, 'function Pl(', 'function Rl('), 'Pl', {
    vr:true, p:{uid:'me'}, d:null, El:()=> 'id', X:x=>x, S:()=>0, Kd:null, Eu:0,
    Dl:m=>saved.push(m), cs:{open:false}, Ar:()=>{}, Dr:()=>{},
    fedoRoomRoute:()=>false, ie:message=>notices.push(message)
  });
  send('test');
  assert.equal(saved[0].t, 'test');
  assert.match(notices[0] ?? '', /сохранено здесь/);
});

test('call starts ringing while permission is pending and exits if the route drops', async () => {
  let route = false, media = 0, rings = 0, ended = 0, resume;
  let pauseMedia=false;
  const globals = {
    vr:true, Va:false, Ga:null, Ya:null, p:{startcam:false}, lt:null, X:x=>x, ie:()=>{},
    fedoRoomRoute:()=>route, Uc:()=>{}, St:()=>{media++;return pauseMedia?new Promise(resolve=>{resume=resolve}):Promise.resolve()},
    Fc:()=>rings++, Ii:()=>{}, Zl:()=>{}, wc:()=>{}, zc:notify=>{
      assert.notEqual(notify,false);
      ended++; globals.Va=false; globals.Ga=null;
    }
  };
  const call = declare(slice(html, 'async function Vc(', 'async function Gc('), 'Vc', globals);
  await call(false);
  assert.equal(media,0);
  route=true;
  pauseMedia=true;
  const pending=call(false);
  assert.equal(rings,1);
  route=false;
  resume();
  await pending;
  assert.equal(rings,1);
  assert.equal(ended,1);
});

test('ntfy sends late ICE candidates and cleans up its gathering listeners', async () => {
  const packets=[], timers=new Map();
  let id=0;
  const peer = new EventTarget();
  peer.iceGatheringState='gathering';
  peer.localDescription={type:'offer',sdp:'a=ice-ufrag:x'};
  const send=declare(slice(html,'function cc(', 'async function dc('),'lc',{
    Yr:peer, Ar:(packet,route)=>packets.push([packet,route]), hs:sdp=>sdp.split('\n')[0],
    setTimeout:callback=>{timers.set(++id,callback);return id},
    clearTimeout:key=>timers.delete(key)
  });
  const pending=send(peer,'offer','other');
  timers.get(1)();
  await nextTick();
  peer.localDescription.sdp+='\na=candidate:late';
  peer.iceGatheringState='complete';
  peer.dispatchEvent(new Event('icegatheringstatechange'));
  await pending;
  assert.deepEqual(packets.map(([packet,route])=>[route,packet.sdp.includes('candidate')]),[
    ['mqtt',false],['ntfy',false],['ntfy',true]
  ]);
  assert.equal(timers.size,0);
});

test('stale music chart cannot replace a newer search', async () => {
  const list={innerHTML:''};
  const music={querySelector:()=>list, querySelectorAll:()=>[]};
  let chart;
  const Vm={tab:'top'};
  const [search,load]=declare(slice(html,'async function Pg(', 'function tgFav('),'[Pg,Rg]',{
    e:()=>music, Vm, wg:()=> 'loading', X:x=>x, ce:x=>x, ng:()=>false, Qm:()=>false,
    gy:'https://example.invalid', hg:()=> 'RU',
    Wh:()=>new Promise(resolve=>{(chart??=[]).push(resolve)}),
    Dg:async()=>[{id:'song'}], Kh:async()=>[], jg:track=>track.id, Ng:()=>{}
  });
  const pending=load();
  await search('song');
  const results=list.innerHTML;
  chart.forEach(resolve=>resolve({data:[]}));
  await pending;
  assert.match(results,/song/);
  assert.equal(list.innerHTML,results);
});

test('service worker keeps page caches separate and times out cached navigation', async () => {
  const origin='https://example.invalid';
  const handlers={}, stores=new Map();
  const makeCache=()=> {
    const items=new Map();
    const key=value=>typeof value==='string'?new URL(value,origin+'/').href:value.url;
    return {
      add:async value=>items.set(key(value),'home'),
      match:async value=>items.get(key(value)),
      put:async (value,response)=>items.set(key(value),response)
    };
  };
  let fetch, timeout;
  vm.runInNewContext(fixture('sw.js'),{
    self:{registration:{scope:origin+'/'},skipWaiting(){},addEventListener:(type,cb)=>{handlers[type]=cb}},
    AbortController, URL, location:{origin},
    caches:{
      open:async name=>{if(!stores.has(name))stores.set(name,makeCache());return stores.get(name)},
      match:async value=>{for(const cache of stores.values()){const result=await cache.match(value);if(result)return result}}
    },
    fetch:(...args)=>fetch(...args), setTimeout:cb=>{timeout=cb;return 1},clearTimeout:()=>{timeout=null}
  });
  let installed;
  handlers.install({waitUntil:promise=>{installed=promise}});
  await installed;
  const request=(path,mode='navigate',cache='default')=>{
    let result;
    handlers.fetch({
      request:{url:origin+path,method:'GET',mode,cache},
      respondWith:promise=>{result=promise},waitUntil:()=>{}
    });
    return result;
  };
  fetch=async()=>({ok:true,type:'basic',clone:()=> 'diagnostics'});
  await request('/net.html');
  fetch=async()=>{throw new Error('blocked')};
  assert.equal(await request('/?room=123456'),'home');
  assert.equal(await request('/net.html'),'diagnostics');
  await assert.rejects(request('/rnn.js','cors'),/blocked/);
  assert.equal(request('/index.html','cors','no-store'),undefined);
  fetch=async (_request,{signal})=>new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason)));
  const stalled=request('/?room=123456');
  await nextTick();
  timeout();
  assert.equal(await stalled,'home');
  fetch=async (_request,{signal})=>({ok:true,type:'basic',clone:()=>({
    arrayBuffer:()=>new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason)))
  })});
  const stalledBody=request('/?room=123456');
  await nextTick();
  assert.equal(typeof timeout,'function');
  timeout();
  assert.equal(await stalledBody,'home');
});

test('diagnostic treats opaque and unauthorized responses as inconclusive', async () => {
  const out={append(){}};
  const diagnostic = declare(script(net),'({site,api,R})',{
    document:{
      getElementById:()=>out,
      createElement:()=>({querySelector:()=>({})})
    },
    location:{origin:'https://self.invalid'}, URL, AbortController,
    setTimeout:()=>1,clearTimeout:()=>{},
    fetch:async(_url,options)=>options.mode==='no-cors'?{type:'opaque',blob:async()=>({})}:{status:401}
  });
  await diagnostic.site('site','https://other.invalid/');
  await diagnostic.api('auth','https://other.invalid/me');
  assert.equal(diagnostic.R.length,2);
  assert(diagnostic.R.every(line=>line.startsWith('~~ ')));
});

test('web startup keeps custom fonts outside the blocking render path', () => {
  const head = html.split('</head>')[0].replace(/<noscript>[\s\S]*?<\/noscript>/g,'');
  const styles = [...head.matchAll(/<link\b[^>]*rel="stylesheet"[^>]*>/g)].map(match=>match[0]);
  assert.equal(styles.length,1);
  assert.match(styles[0],/href="fonts\.css" media="print" onload="this\.media='all'"/);
  assert.doesNotMatch(head, /rel="preload"[^>]*as="font"/);
  assert.match(html,/<noscript><link rel="stylesheet" href="fonts\.css">/);
});

test('TURN worker requests share an in-flight fetch and ignore a switched account', async () => {
  let requests=0, finish;
  const state={acct:{token:'test-token'}};
  const [fetchTurn,servers]=declare(slice(html,'let Gi=[],Yi=0;', 'function Wi('),'[zi,()=>Gi]',{
    p:state, Vi:'https://example.invalid', AbortController, setTimeout:()=>1, clearTimeout:()=>{},
    fetch:()=>{requests++;return new Promise(resolve=>{finish=resolve})}
  });
  const pending=fetchTurn();
  assert.equal(fetchTurn(true),pending);
  assert.equal(requests,1);
  state.acct={token:'other-token'};
  finish({ok:true,json:async()=>({iceServers:[{urls:'turn:example.invalid',username:'mock',credential:'mock'}]})});
  await pending;
  assert.equal(servers().length,0);
});

test('TCP recovery keeps all configured relays and the elected peer starts ICE', () => {
  const iceServers=[
    {urls:['stun:stun.example:3478']},
    {urls:['turn:relay.example:3478?transport=udp','turn:relay.example:443?transport=tcp'],username:'a',credential:'b'},
    {urls:'turns:turn.cloudflare.com:443?transport=tcp',username:'c',credential:'d'}
  ];
  const events=[];
  const globals={
    Wi:()=>({iceServers}),Ms:false,Sr:'b',Wr:'a',as:0,Oc:{},
    Yr:{_ok:true,getConfiguration:()=>({}),setConfiguration:config=>events.push(config)},
    dc:()=>events.push('restart'),Us:packet=>events.push(packet.type),
  };
  const [recover,setMode]=declare(slice(html,'function $s(){','function As('),'[Es, mode=>{Cs=mode}]',globals);
  setMode(1);
  recover();
  assert.equal(events[0].iceTransportPolicy,'relay');
  assert.deepEqual(JSON.parse(JSON.stringify(events[0].iceServers.map(server=>server.urls))),[
    ['turn:relay.example:443?transport=tcp'],['turns:turn.cloudflare.com:443?transport=tcp']
  ]);
  assert.equal(events[1],'restart');
  globals.Sr='0';
  setMode(0);
  recover();
  assert.equal(events[2].iceTransportPolicy,'all');
  assert.equal(events[3],'qfix');
});

test('ntfy history drops a stalled download and stale data from the prior room', async () => {
  const received=[];
  let timer,fetch;
  const Transport=declare(slice(html,'class mr', 'let hr='),'mr',{
    AbortController,setTimeout:callback=>{timer=callback;return 1},clearTimeout:()=>{timer=null},
    fetch:(...args)=>fetch(...args)
  });
  const transport=Object.create(Transport.prototype);
  transport.ctopic='old';
  transport.recv=value=>received.push(value);
  fetch=async (_url,{signal})=>({ok:true,text:()=>new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason)))});
  const pending=transport.history();
  await nextTick();
  timer();
  await pending;
  assert.equal(timer,null);
  let release;
  fetch=async ()=>({ok:true,text:()=>new Promise(resolve=>{release=resolve})});
  const stale=transport.history();
  await nextTick();
  transport.ctopic='new';
  release('{"event":"message","message":"old"}');
  await stale;
  assert.deepEqual(received,[]);
});
