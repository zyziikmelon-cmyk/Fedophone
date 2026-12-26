import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import vm from 'node:vm';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
function section(start, end) {
  const first = html.indexOf(start);
  const last = html.indexOf(end, first + start.length);
  assert(first >= 0 && last > first, start);
  return html.slice(first, last);
}

const clientCode = [
  section('const chatStoragePrefix = ', ';')+';',
  section('function roomStorageKey(', 'function loadChatRooms('),
  section('let hr=null,gr=', 'const Lr='),
  section('async function Cr(', 'const Rr=Ki.map('),
  section('function Fc(', 'Ni.every(2e3,(()=>{if(!vr||Yr'),
  section('function Pc(', 'function Rc('),
  section('function Hc(', 'function Kc('),
  section('function Xc(', 'function nl('),
  section('async function vc(', 'function wc('),
  section('function wc(', 'function kc('),
  section('function Ec(', 'function Ac('),
  section('const Ml=()=>', 'try{navigator.storage'),
  section('function $l(', 'function Rl('),
  section('function bt(', 'var $t=null'),
  section('let guestChoice=0;', 'let qy=!1;')
].join('\n');

const noop = () => {};
function storage() {
  const values = new Map();
  return {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: key => values.delete(key)
  };
}

function network() {
  const endpoints = [];
  const packets = [];
  const sends = [];
  return {
    sends,
    endpoint(deliver) {
      const endpoint = {
        topic: null,
        setTopic(topic) { this.topic = topic; },
        pub(bytes, envelope) {
          sends.push(envelope.t);
          for (const receiver of endpoints) {
            if (receiver.topic === this.topic) {
              // Two copies emulate redundant relay delivery.
              packets.push(() => receiver.deliver(bytes), () => receiver.deliver(bytes));
            }
          }
        },
        deliver,
        disconnect() { this.topic = null; }
      };
      endpoints.push(endpoint);
      return endpoint;
    },
    async drain() {
      for (let i = 0; i < 10 && packets.length; i++) {
        const batch = packets.splice(0);
        for (const deliver of batch) await deliver();
      }
      assert.equal(packets.length, 0, 'signaling queue should quiesce');
    }
  };
}

function track() {
  return {
    readyState: 'live',
    stop() { this.readyState = 'ended'; }
  };
}

function client(relay, name, localStorage = storage(), sessionStorage = storage()) {
  const guestButton = {};
  const fields = new Map();
  const requests = [];
  const notices = [];
  const timers = new Map();
  const updates = [];
  const publishing = [];
  const location = {pathname: '/index.html', search: '', href: ''};
  const classes = {add: noop, remove: noop, toggle: noop};
  const p = JSON.parse(localStorage.getItem('profile') || 'null') || {uid: name};
  function element(id) {
    if (!fields.has(id)) fields.set(id, {value: '', style: {}, classList: classes, remove: noop});
    return fields.get(id);
  }
  let nextTimer = 0;
  const context = vm.createContext({
    Lr: false, d: null, p, Ji: new TextEncoder(), Qi: new TextDecoder(),
    trackPublish(pending) { publishing.push(pending); return pending; },
    crypto: webcrypto, Uint8Array, Rr: [], mr: class {}, Za: 0, Ja: '', ei: 0, Xa: 0,
    Yr: null, Zl: noop, tc: noop, yi: noop, Ba: {nick: 'Peer'}, Wr: null,
    localStorage, sessionStorage, location, URLSearchParams,
    history: {replaceState(_state, _title, url) { location.search = new URL(url, 'http://localhost').search; }},
    document: {body: {classList: classes}, getElementById: element, querySelectorAll: () => [guestButton]},
    window: {crypto: webcrypto, RTCPeerConnection: class {}},
    navigator: {mediaDevices: {getUserMedia(constraints) {
      return new Promise(resolve => requests.push({constraints, resolve}));
    }}},
    setTimeout(callback, delay) { const id = ++nextTimer; timers.set(id, {callback, delay}); return id; },
    clearTimeout: id => timers.delete(id), clearInterval: noop,
    e: element, zi: noop, Ue: noop, Ve: noop, g: () => localStorage.setItem('profile', JSON.stringify(p)),
    ie: text => notices.push(text), X: text => text, ee: text => text,
    tp: () => '', Xf: () => null, Jf: new Set(), kc: noop, gc: noop, Hr: noop,
    sc: noop, _r: {history: noop}, dm: noop, S: () => 0,
    kl: [], xl: new Set(), Hd: noop, me: [], ye: [], im: {on: false}, Yl: noop,
    Gl: noop, bu: noop, fe: () => false, Kd: null, Eu: 0, Xd: () => new Set(), Gd: () => '',
    Jl: noop, od: noop, restoreChatDraft: noop, chatScope: 'guest',
    cs: {open: false, send: noop}, fedoRoomRoute: () => true,
    Va: false, Ya: null, Ga: null, za: 0, ft: false, lt: null, ct: null, ts: false, ht: false, gt: false,
    Pa: {}, Ra: null, ss: 0, Wa: 0, Oc: {}, qs: {}, Cs: 0, Dn: false,
    Uc: noop, Ii: noop, Kc: () => updates.push('ring'), Zc: noop, zl: noop, Bc: noop, Nc: noop,
    Mi: {join: noop, leave: noop, msg: noop}, Rs: noop, ia: noop, qn: noop, Pn: noop,
    On: noop, go: noop, Md: noop, Ft: noop, ot: noop, yt: () => ({}), vt: () => ({})
  });
  const run = code => vm.runInContext(code, context);
  run(clientCode);
  run('const sendRoomEnvelope = Ar; Ar = (...args) => trackPublish(sendRoomEnvelope(...args));');
  const endpoint = relay.endpoint(async bytes => {
    await context.Pr(bytes, 'm');
    await run('Tr');
  });
  context.Rr.push(endpoint);
  return {
    run, requests, notices, updates, location, localStorage, sessionStorage,
    enterGuest() {
      element('wnick').value = name;
      guestButton.onclick();
      assert.equal(p.guest, 1);
      assert.equal(element('nick').value, name);
      assert.match(notices.at(-1), /Гостевой вход/);
    },
    async join(room) { element('room').value = room; await context.bc(); },
    async publish() { await Promise.all(publishing.splice(0)); },
    texts() { return Array.from(run('kl'), message => message.t); },
    navigate() {
      const transition = [...timers.values()].find(timer => timer.delay === 250);
      assert(transition, 'room switch schedules navigation');
      transition.callback();
      endpoint.disconnect();
      return new URL(location.href, 'http://localhost').searchParams.get('room');
    }
  };
}

async function callPeers() {
  const relay = network();
  const caller = client(relay, 'Caller');
  const callee = client(relay, 'Callee');
  await Promise.all([caller.join('callqa1'), callee.join('callqa1')]);
  const outgoing = caller.run('Vc(true)');
  const mic = track();
  const camera = track();
  caller.requests.shift().resolve({getAudioTracks: () => [mic], getVideoTracks: () => [camera]});
  await outgoing;
  await caller.publish();
  await relay.drain();
  assert.deepEqual(callee.updates, ['ring']);
  return {relay, caller, callee, mic, camera};
}

test('two guests exchange deduplicated chat and keep history scoped across room navigation', async () => {
  const relay = network();
  const alice = client(relay, 'Alice');
  const bob = client(relay, 'Bob');
  alice.enterGuest();
  bob.enterGuest();
  await Promise.all([alice.join('roomqa1'), bob.join('roomqa1')]);
  alice.run('Pl("first message")');
  await alice.publish();
  await relay.drain();
  assert.deepEqual(alice.texts(), ['first message']);
  assert.deepEqual(bob.texts(), ['first message']);
  assert.equal(JSON.parse(bob.run('localStorage.getItem(roomStorageKey("hist", "roomqa1"))'))[0].t, 'first message');

  bob.run('Ec("roomqa2")');
  await bob.publish();
  await relay.drain();
  assert.equal(bob.sessionStorage.getItem('fp-rejoin'), null);
  const room = bob.navigate();
  assert.equal(room, 'roomqa2');
  const movedBob = client(relay, 'Bob', bob.localStorage, bob.sessionStorage);
  await movedBob.join(room);
  alice.run('Pl("old room only")');
  movedBob.run('Pl("new room only")');
  await Promise.all([alice.publish(), movedBob.publish()]);
  await relay.drain();
  assert.deepEqual(alice.texts(), ['first message', 'old room only']);
  assert.deepEqual(movedBob.texts(), ['new room only']);
  movedBob.run('Ec("roomqa1")');
  await movedBob.publish();
  await relay.drain();
  const backInFirstRoom = client(relay, 'Bob', bob.localStorage, bob.sessionStorage);
  await backInFirstRoom.join(movedBob.navigate());
  assert.deepEqual(backInFirstRoom.texts(), ['first message']);
});

test('two peers accept and hang up a call, releasing both clients’ media', async () => {
  const {relay, caller, callee, mic, camera} = await callPeers();
  const answering = callee.run('Gc(false)');
  const otherMic = track();
  callee.requests.shift().resolve({getAudioTracks: () => [otherMic]});
  await answering;
  await callee.publish();
  await relay.drain();
  assert(caller.run('Va && za > 0 && Ga === null'));
  assert(callee.run('Va && za > 0'));

  caller.run('zc(true)');
  await caller.publish();
  await relay.drain();
  for (const peer of [caller, callee]) {
    assert(peer.run('!Va && !Ga && !Ya && !ct && !lt'));
    assert.equal(JSON.parse(peer.sessionStorage.getItem('fp-rejoin')).call, 0);
  }
  for (const mediaTrack of [mic, camera, otherMic]) assert.equal(mediaTrack.readyState, 'ended');
});

test('remote hangup during video permission releases late media and suppresses late accept', async () => {
  const {relay, caller, callee} = await callPeers();
  const answering = callee.run('Gc(true)');
  const permission = callee.requests.shift();
  assert(permission.constraints.audio && permission.constraints.video);

  caller.run('zc(true)');
  await caller.publish();
  await relay.drain();
  assert.equal(callee.run('Va'), false);

  const lateMic = track();
  const lateCamera = track();
  const acceptsBeforeLatePermission = relay.sends.filter(type => type === 'accept').length;
  assert.equal(acceptsBeforeLatePermission, 1);
  permission.resolve({getAudioTracks: () => [lateMic], getVideoTracks: () => [lateCamera]});
  await answering;
  await callee.publish();
  await relay.drain();
  assert.deepEqual({
    mic: lateMic.readyState, camera: lateCamera.readyState,
    liveTracks: callee.run('!!ct || !!lt'),
    accepts: relay.sends.filter(type => type === 'accept').length
  }, {mic: 'ended', camera: 'ended', liveTracks: false, accepts: acceptsBeforeLatePermission});
});

test('a cancelled audio-only answer cannot replace the microphone of a later call', async () => {
  const {relay, caller, callee} = await callPeers();
  const firstAnswer = callee.run('Gc(false)');
  const firstPermission = callee.requests.shift();

  caller.run('zc(true)');
  await caller.publish();
  await relay.drain();
  const outgoing = caller.run('Vc(false)');
  caller.requests.shift().resolve({getAudioTracks: () => [track()]});
  await outgoing;
  await caller.publish();
  await relay.drain();

  const secondAnswer = callee.run('Gc(false)');
  const secondPermission = callee.requests.shift();
  assert(secondPermission, 'a cancelled request should not block the next call');
  const currentMic = track();
  secondPermission.resolve({getAudioTracks: () => [currentMic]});
  await secondAnswer;
  const lateMic = track();
  firstPermission.resolve({getAudioTracks: () => [lateMic]});
  await firstAnswer;
  await callee.publish();
  await relay.drain();

  assert.equal(lateMic.readyState, 'ended');
  assert.equal(currentMic.readyState, 'live');
  assert.equal(callee.run('ct'), currentMic);
  assert.equal(relay.sends.filter(type => type === 'accept').length, 2);
});

test('remote hangup stops a camera obtained after an in-call video upgrade', async () => {
  const {relay, caller, callee} = await callPeers();
  const answering = callee.run('Gc(false)');
  callee.requests.shift().resolve({getAudioTracks: () => [track()]});
  await answering;
  await callee.publish();
  await relay.drain();

  await callee.run('Vc(true)');
  const permission = callee.requests.shift();
  assert(permission.constraints.video && !permission.constraints.audio);

  caller.run('zc(true)');
  await caller.publish();
  await relay.drain();
  const lateCamera = track();
  permission.resolve({getVideoTracks: () => [lateCamera]});
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(lateCamera.readyState, 'ended');
  assert(callee.run('!Va && !ft && !lt && !gt'));
});
