import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const page = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
function code(start,end) {
  const first=page.indexOf(start);
  const last=page.indexOf(end,first+start.length);
  assert.ok(first>=0&&last>first,start);
  return page.slice(first,last);
}
const controller = code('var to={ctl:false','function ao()')+
  code('function go(notify)','var bo=')+
  code('function $o(){','var Ao=null');

function client(extra={}) {
  const packets=[], native=[], frames=new Map(), listeners=new Map();
  const context={...extra};
  let nextFrame=0;
  const noop=()=>{};
  const element=id=>{
    const data={
      addEventListener:(type,fn)=>listeners.set(id+':'+type,fn),
      matches:()=>true, closest:()=>null,
      getBoundingClientRect:()=>({left:0,top:0,width:400,height:400}),
      videoWidth:1600,videoHeight:900,hidden:true,
    };
    return data;
  };
  const nodes=Object.fromEntries(['rcbtn','rcgame','rcstop','tthem','rv'].map(id=>[id,element(id)]));
  const document={
    addEventListener:(type,fn)=>listeners.set('document:'+type,fn),
    exitPointerLock(){document.pointerLockElement=null;},
    hidden:false,pointerLockElement:null
  };
  const track={readyState:'live'};
  Object.assign(context,{
    document,e:id=>nodes[id],Va:true,Ba:{nick:'Friend',scr:true},
    dt:{getVideoTracks:()=>[track]},zr:{bufferedAmount:0},
    cs:{open:true,send:packet=>packets.push(packet)},crypto:webcrypto,
    X:s=>s,ee:s=>s,ao:noop,sa:noop,ie:noop,fo:noop,mo:{},ho:noop,so:()=>true,Td:noop,Mo:false,
    getComputedStyle:()=>({objectFit:'contain'}),
    setTimeout:noop,setInterval:noop,
    requestAnimationFrame(fn){const id=++nextFrame;frames.set(id,fn);return id;},
    cancelAnimationFrame(id){frames.delete(id);},
    window:{addEventListener:(type,fn)=>listeners.set('window:'+type,fn),fedoDesktop:{
      rcGame:true,rcAsk:async()=>true,rcStop:()=>native.push('stop'),rc:input=>native.push(input)
    }},
    ...extra
  });
  const rc=vm.runInNewContext(controller+'\n({vo,yo,go,to,rcPointer})',context);
  const event=(type,props={})=>({
    type,button:0,clientX:200,clientY:200,movementX:0,movementY:0,target:{closest:()=>null},
    stopPropagation:noop,preventDefault:noop,...props,
  });
  return {packets,native,context,rc,track,frames,listeners,document,nodes,event};
}

const settle=()=>new Promise(resolve=>setImmediate(resolve));
async function connect(viewer,host,mode='mouse'){
  viewer.rc.vo(mode);
  const ask=viewer.packets.shift();
  assert.equal(ask.op,'ask');
  host.rc.yo(ask);
  await settle();
  const permission=host.packets.shift();
  assert.equal(permission.op,'ok');
  assert.equal(permission.sid,ask.sid);
  viewer.rc.yo(permission);
  assert.equal(viewer.rc.to.ctl,true);
  return ask;
}

test('a consent, click, and release are scoped to one active call',async()=>{
  const viewer=client(),host=client();
  const ask=await connect(viewer,host);
  viewer.rc.rcPointer(viewer.event('pointerdown'));
  viewer.rc.rcPointer(viewer.event('pointerup'));
  assert.deepEqual(viewer.packets.map(p=>p.op),['m','b','m','b']);
  viewer.packets.splice(0).forEach(packet=>host.rc.yo(packet));
  assert.deepEqual(host.native.map(input=>input.k),['m','b','m','b']);
  assert.deepEqual(host.native.filter(input=>input.k==='b').map(input=>input.d),[1,0]);
  viewer.rc.go(true);
  host.rc.yo(viewer.packets.shift());
  assert.equal(host.rc.to.lent,false);
  assert.equal(host.native.at(-1),'stop');
  const next=await connect(viewer,host);
  assert.notEqual(next.sid,ask.sid);
  viewer.rc.yo({op:'stop',sid:ask.sid});
  assert.equal(viewer.rc.to.ctl,true,'a response to the old request cannot stop the new request');
});

test('stopping screen sharing while consent is pending rejects a late answer',async()=>{
  let approve;
  const host=client();
  host.context.window.fedoDesktop.rcAsk=()=>new Promise(resolve=>{approve=resolve;});
  const viewer=client();
  viewer.rc.vo('game');
  host.rc.yo(viewer.packets.shift());
  await settle();
  host.context.dt=null;
  host.rc.go(true);
  assert.equal(host.native.at(-1),'stop');
  approve(true);
  await settle();
  assert.equal(host.rc.to.lent,false);
  assert.ok(!host.packets.some(packet=>packet.op==='ok'));
});

test('motion coalesces, drops during backpressure and never queues across blur',async()=>{
  const viewer=client(),host=client();
  await connect(viewer,host);
  for(let n=0;n<100;n++)viewer.rc.rcPointer(viewer.event('pointermove',{clientX:n+50}));
  assert.equal(viewer.frames.size,1);
  assert.equal(viewer.packets.length,0);
  [...viewer.frames.values()][0]();
  assert.equal(viewer.packets.length,1);
  assert.equal(viewer.packets.pop().x,149/400);
  viewer.context.zr.bufferedAmount=9000;
  viewer.rc.rcPointer(viewer.event('pointermove'));
  [...viewer.frames.values()][0]();
  viewer.rc.rcPointer(viewer.event('pointerdown'));
  assert.equal(viewer.packets.length,0);
  viewer.context.zr.bufferedAmount=0;
  viewer.rc.rcPointer(viewer.event('pointerdown'));
  viewer.rc.rcPointer(viewer.event('pointermove'));
  viewer.listeners.get('window:blur')();
  assert.equal(viewer.frames.size,0);
  assert.equal(viewer.packets.at(-1).d,0);
  assert.equal(viewer.rc.to.btn.size,0);
});

test('game input starts after pointer lock and releases when it is lost',async()=>{
  const viewer=client(),host=client();
  await connect(viewer,host,'game');
  const down=viewer.listeners.get('document:keydown');
  down(viewer.event('keydown',{code:'KeyW'}));
  assert.equal(viewer.packets.length,0);
  viewer.document.pointerLockElement=viewer.nodes.tthem;
  viewer.listeners.get('document:pointerlockchange')();
  down(viewer.event('keydown',{code:'KeyW'}));
  down(viewer.event('keydown',{code:'KeyW',repeat:true}));
  viewer.rc.rcPointer(viewer.event('pointermove',{movementX:8,movementY:-4}));
  viewer.rc.rcPointer(viewer.event('pointerdown'));
  assert.deepEqual(viewer.packets.map(packet=>packet.op),['k','r','b']);
  viewer.document.pointerLockElement=null;
  viewer.listeners.get('document:pointerlockchange')();
  assert.deepEqual(viewer.packets.slice(-2).map(p=>p.d),[0,0]);
  viewer.packets.forEach(packet=>host.rc.yo(packet));
  assert.deepEqual(host.native.map(input=>input.k),['k','r','b','k','b']);
});

test('sharing an ended track and issuing a request before the data channel opens are denied',async()=>{
  const viewer=client(),host=client();
  viewer.context.cs.open=false;
  viewer.rc.vo('mouse');
  assert.equal(viewer.packets.length,0);
  viewer.context.cs.open=true;
  viewer.rc.vo('mouse');
  host.track.readyState='ended';
  host.rc.yo(viewer.packets.shift());
  assert.equal(host.packets[0].op,'no');
  assert.equal(host.rc.to.lent,false);
});
