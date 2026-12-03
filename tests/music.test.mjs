import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import vm from 'node:vm';

const html = readFileSync(process.env.FEDO_MUSIC_BASE ?? new URL('../index.html', import.meta.url), 'utf8');
const turn = () => new Promise(resolve => setImmediate(resolve));
const track = id => ({id, ti:id, ar:'Artist'});

function code(start, end) {
  const from = html.indexOf(start);
  const to = html.indexOf(end, from + start.length);
  assert(from >= 0 && to > from, start);
  return html.slice(from, to);
}

function deferred() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return {promise, resolve};
}

function player(overrides = {}) {
  let audio;
  const requests = new Map();
  const nodes = new Map();
  const classes = {add() {}, remove() {}, toggle() {}};
  const doc = {
    body: {classList:classes, append: el => nodes.set(el.id, el)},
    head: {append: el => nodes.set('script', el)},
    createElement: tag => ({
      tag,
      set innerHTML(_) {
        const child = {replaceWith: el => nodes.set('muytp', el)};
        nodes.set('muytp', child);
      },
      append: el => nodes.set(el.id, el),
      remove() { nodes.delete(this.id); }
    })
  };
  const globals = {
    Audio: class extends EventTarget {
      paused = true;
      currentTime = 0;
      readyState = 0;
      played = [];
      get currentSrc() { return this.src ?? ''; }
      play() {
        this.paused = false;
        this.played.push(this.src);
        return Promise.resolve();
      }
      pause() { this.paused = true; }
      load() { this.readyState = 0; this.currentTime = 0; }
      removeAttribute() { delete this.src; }
      constructor() { super(); audio = this; }
    },
    e: id => nodes.get(id),
    document: doc,
    window: {},
    location: {origin:'https://local.invalid'},
    setTimeout: () => 1,
    clearTimeout() {},
    setInterval: () => 1,
    clearInterval() {},
    rg: song => {
      const request = deferred();
      requests.set(song.id, request);
      return request.promise;
    },
    zh: song => 'https://local.invalid/' + song.id,
    ph() {}, Bh() {}, mh() {},
    ...overrides
  };
  const facade = vm.runInNewContext(
    'const ' + code('Vm={list:', ',Object.assign(Hm,') + '; Vm.a',
    globals
  );
  return {facade, audio, requests, nodes, globals};
}

test('native metadata applies only the current track seek', () => {
  const {facade, audio} = player();
  facade.load(track('a001'), 35, true);
  facade.load(track('a002'), 0, true);
  audio.readyState = 1;
  audio.dispatchEvent(new Event('loadedmetadata'));
  assert.equal(audio.currentTime, 0);
});

test('Yandex pending load honors a later pause and a zero seek', async () => {
  const {facade, requests, audio} = player();
  facade.load(track('x1'), 35, false);
  facade.pause();
  facade.currentTime = 0;
  requests.get('x1').resolve('https://local.invalid/new');
  await turn();
  audio.readyState = 1;
  audio.dispatchEvent(new Event('loadedmetadata'));
  assert.equal(audio.currentTime, 0);
  assert.deepEqual(audio.played, []);
});

test('resuming pending Yandex cannot replay the previous source', async () => {
  const {facade, requests, audio} = player();
  facade.load(track('a001'), 0, false);
  facade.load(track('x1'), 0, true);
  await facade.play();
  assert.deepEqual(audio.played, ['https://local.invalid/a001']);
  requests.get('x1').resolve('https://local.invalid/new');
  await turn();
  assert.deepEqual(audio.played, ['https://local.invalid/a001', 'https://local.invalid/new']);
});

test('YouTube readiness applies only the latest video and pending commands', async () => {
  const calls = [];
  let events;
  class Player {
    constructor(_frame, opts) { events = opts.events; }
    setVolume() {}
    unMute() {}
    playVideo() { calls.push('play'); }
    pauseVideo() { calls.push('pause'); }
    loadVideoById({videoId, startSeconds}) { calls.push(['load', videoId, startSeconds]); }
    cueVideoById({videoId, startSeconds}) { calls.push(['cue', videoId, startSeconds]); }
  }
  const YT = {Player};
  const {facade} = player({YT, window:{YT}});
  facade.load(track('yaaaaaaaaaaa'), 5, false);
  await turn();
  facade.load(track('ybbbbbbbbbbb'), 8, false);
  facade.pause();
  facade.currentTime = 17;
  events.onReady();
  await turn();
  assert.deepEqual(calls.filter(call => call !== 'pause'), [['cue', 'bbbbbbbbbbb', 17]]);
});

test('YouTube API error leaves later attempts free to reload the SDK', async () => {
  const {facade, nodes} = player();
  let errors = 0;
  facade.onerror = () => errors++;
  facade.load(track('yaaaaaaaaaaa'), 0, false);
  const firstScript = nodes.get('script');
  firstScript.onerror();
  await turn();
  assert.equal(errors, 1);
  facade.load(track('ybbbbbbbbbbb'), 0, false);
  assert.notEqual(nodes.get('script'), firstScript);
});

test('a repeated lyrics render has one request and stale same-ID responses are ignored', async () => {
  const requests = [];
  const lyrics = {};
  const Vm = {cur:track('x1'), a:{duration:180}};
  const globals = {Vm, e: () => ({querySelector: () => lyrics}), X: value => value, ce: value => value,
    Yg() {},
    Wh: () => {
      const pending = deferred();
      requests.push(pending);
      return pending.promise;
    }
  };
  const getLyrics = vm.runInNewContext(code('async function Gg(', 'function Yg(') + '; Gg', globals);
  const first = getLyrics();
  const duplicate = getLyrics();
  assert.equal(requests.length, 3);
  Vm.cur = track('x2');
  const second = getLyrics();
  Vm.cur = track('x1');
  const current = getLyrics();
  for (const i of [0, 3, 6]) {
    requests[i].resolve({plainLyrics: i === 6 ? 'Current' : 'Stale'});
    requests[i + 1].resolve([]);
    requests[i + 2].resolve([]);
  }
  await Promise.all([first, duplicate, second, current]);
  assert.equal(Vm.ly.l[0].x, 'Current');
});

test('late image cannot restore palette after cover changes or disappears', () => {
  const images = [], vars = new Map(), classes = new Set();
  const node = {
    classList: {add: key => classes.add(key), remove: key => classes.delete(key)},
    style: {setProperty: (key, value) => vars.set(key, value), removeProperty: key => vars.delete(key)}
  };
  const context = {Vm:{}, e: () => node, Gh: () => true, Image: class { constructor() { images.push(this); } },
    document: {createElement: () => ({getContext: () => ({drawImage() {}, getImageData: () => ({
      data: new Uint8ClampedArray([255, 45, 100, 255])
    })}), toDataURL: () => 'data:image/png;base64,current'})}};
  const palette = vm.runInNewContext(code('function yg(', 'function vg(') + '; yg', context);
  palette('first');
  palette('second');
  images[1].onload();
  assert(vars.has('--martl'));
  palette('');
  images[0].onload();
  assert.equal(classes.has('artok'), false);
  assert.equal(vars.size, 0);
});


test('returning to the same track object starts a fresh lyrics request', async () => {
  const requests = [];
  const firstTrack = track('x1');
  const Vm = {cur:firstTrack, a:{duration:180}};
  const lyrics = {};
  const getLyrics = vm.runInNewContext(code('async function Gg(', 'function Yg(') + '; Gg', {
    Vm, e: () => ({querySelector: () => lyrics}), X: value => value, ce: value => value,
    Yg() {}, Wh: () => {
      const pending = deferred();
      requests.push(pending);
      return pending.promise;
    }
  });
  const first = getLyrics();
  Vm.cur = track('x2');
  Vm.lyFor = null; // Track transition in Hg
  Vm.cur = firstTrack;
  const current = getLyrics();
  for (const i of [3, 0]) {
    requests[i].resolve({plainLyrics: i === 3 ? 'Current' : 'Stale'});
    requests[i + 1].resolve([]);
    requests[i + 2].resolve([]);
    await turn();
  }
  await Promise.all([first, current]);
  assert.equal(Vm.ly.l[0].x, 'Current');
});

test('a response from a previous Yandex session is discarded and its deadline cleared', async () => {
  const pending = deferred();
  let account = 'previous', cleared = null;
  const request = vm.runInNewContext(code('async function ag(', 'async function ig(') + '; ag', {
    eg: () => account, gy: 'https://local.invalid', AbortController,
    setTimeout: () => 42, clearTimeout: id => { cleared = id; },
    fetch: async () => ({ok:true, json: () => pending.promise})
  });
  const result = request('chart', 500);
  account = 'current';
  pending.resolve({data:['old']});
  assert.equal(await result, null);
  assert.equal(cleared, 42);
});

test('closing karaoke cancels an open permission prompt and releases a late stream', async () => {
  const pending = deferred();
  const node = {hidden:false};
  const Vm = {cur:track('x1')};
  let calls = 0, stopped = 0;
  const karaoke = vm.runInNewContext(code('async function zp(', 'function Wp(') +
    '; ({start:zp, stop:()=>typeof stopKaraoke==="function"?stopKaraoke():Vm.sing?.stop()})', {
    Vm, e: () => node,
    ct: null, navigator:{mediaDevices:{getUserMedia: () => { calls++; return pending.promise; }}},
    it: () => { throw new Error('cancelled capture must not create an AudioContext'); }
  });
  const first = karaoke.start();
  const second = karaoke.start();
  node.hidden = true;
  karaoke.stop();
  pending.resolve({getTracks: () => [{stop: () => stopped++}]});
  const settled = await Promise.allSettled([first, second]);
  assert.equal(calls, 1);
  assert.equal(stopped, 1);
  assert(settled.every(result => result.status === "fulfilled"));
});


test('a small explicit seek transmits the target before the local clock catches up', () => {
  const messages = [], changes = [];
  const Vm = {cur:track('x1'), a:{currentTime:12, duration:100, paused:false}};
  const globals = {
    Vm, Va:true, d:null, cs:{open:true, send: message => messages.push(message)}, p:{},
    Yh: () => true, ug() {}, Hg: (...args) => changes.push(args)
  };
  const sync = vm.runInNewContext(code('function Jg(', 'function Xg(') + '; ({Jg,Qg})', globals);
  sync.Jg(undefined, 13);
  assert.equal(messages[0].t, 13);
  assert.equal(messages[0].seek, 1);
  sync.Qg(messages[0]);
  assert.equal(changes[0][2], 13);
});

test('a channel never sends or consumes music sync even with a stale call', () => {
  const unexpected = () => assert.fail('channel music must stay local');
  const sync = vm.runInNewContext(code('function Jg(', 'function Xg(') + '; ({Jg,Qg})', {
    d:{k:'c'}, Va:true, im:{on:true}, p:{}, Vm:{cur:track('x1'),a:{}},
    cs:{open:true,send:unexpected}, Ar:unexpected, Yh:unexpected
  });
  sync.Jg();
  sync.Qg({tr:track('x1')});
  sync.Qg({tr:track('x1')},true);
});

test('a group shares music control only while in its group call', async () => {
  const sent = [], changes = [];
  const globals = {
    d:{k:'g'}, Va:false, im:{on:false}, p:{}, Vm:{cur:track('x1'),a:{currentTime:3,paused:false}},
    Ar:async packet=>sent.push(packet), Yh:()=>true, ug(){}, Hg:(...args)=>changes.push(args)
  };
  const sync = vm.runInNewContext(code('function Jg(', 'function Xg(') + '; ({Jg,Qg})', globals);
  sync.Jg(true,12);
  assert.equal(sent.length,0);
  globals.im.on=true;
  sync.Jg(true,12);
  assert.equal(sent[0].t,'groupMusic');
  sync.Qg(sent[0].m,true);
  assert.equal(changes[0][2],12);
  globals.p.msync=false;
  sync.Jg(false);
  sync.Qg(sent[0].m,true);
  assert.equal(sent.length,1);
  assert.equal(changes.length,1);
});

test('a delayed cover lookup may be retried after a transient failure', async () => {
  const Fg = new Map();
  let requests = 0;
  const cover = vm.runInNewContext(code('function Ig(', 'function Ug(') + '; Ig', {
    Vm:{}, Fg, gy:'https://local.invalid', Mg: value => value.toLowerCase(),
    Wh: async () => ++requests === 1 ? null : {ok:true, data:[
      {ar:'Artist', ti:'Title', art:'https://local.invalid/title.jpg'}
    ]}
  });
  const song = {id:'yabcdefghijk', ti:'Title', ar:'Artist'};
  assert.equal(await cover(song), '');
  assert.equal(await cover(song), 'https://local.invalid/title.jpg');
  assert.equal(requests, 2);
});


test('a late Wave continuation cannot replace a track chosen in the meantime', async () => {
  const pending = deferred();
  const first = track('x1'), next = track('x2'), chosen = track('a001');
  const Vm = {cur:first, ctx:[first], ctxTab:'wave', tab:'fav', a:{}};
  const played = [];
  const nextTrack = vm.runInNewContext(code('function Vg(', 'async function Gg(') + '; Vg', {
    Vm, p:{}, Uh: () => pending.promise, Sh() {}, Hg: song => played.push(song.id)
  });
  nextTrack(1, true);
  Vm.cur = chosen;
  Vm.ctx = [first,next];
  pending.resolve(true);
  await turn();
  assert.deepEqual(played, []);
});

test('switching away from YouTube releases the iframe and ignores its late events', async () => {
  let events, destroyed = 0, ended = 0;
  class Player {
    constructor(_iframe, opts) { events = opts.events; }
    setVolume() {}
    unMute() {}
    playVideo() {}
    pauseVideo() {}
    loadVideoById() {}
    destroy() { destroyed++; }
  }
  const YT = {Player};
  const {facade, nodes} = player({YT, window:{YT}});
  facade.onended = () => ended++;
  facade.load(track('yabcdefghijk'), 0, false);
  await turn();
  events.onReady();
  await turn();
  facade.load(track('a001'), 0, true);
  assert.equal(destroyed, 1);
  assert.equal(nodes.has('muyt'), false);
  events.onStateChange({data:0});
  assert.equal(ended, 0);
});

test('YouTube autoplay blocking waits for Play and embedding denial is a separate error', async () => {
  const calls = [];
  let events;
  class Player {
    constructor(_frame, options) { events = options.events; }
    setVolume() {}
    unMute() {}
    loadVideoById() {}
    playVideo() { calls.push('play'); }
    pauseVideo() {}
  }
  const YT = {Player};
  const {facade, nodes} = player({YT, window:{YT}});
  const errors = [];
  let blocks = 0;
  facade.onerror = reason => errors.push([reason, nodes.has('muyt')]);
  facade.onblocked = () => blocks++;
  facade.load(track('yaaaaaaaaaaa'), 0, false);
  await turn();
  events.onReady();
  await turn();
  events.onAutoplayBlocked();
  assert.equal(facade.paused, true);
  assert.equal(facade.failed, false);
  assert.equal(blocks, 1);
  assert.deepEqual(errors, []);
  await facade.play();
  assert.deepEqual(calls, ['play']);
  events.onError({data:150});
  assert.equal(facade.failed, true);
  assert.deepEqual(errors, [[150, false]]);
  await facade.play();
  assert.deepEqual(calls, ['play']);
});

test('YouTube keeps an embedding denial raised before readiness', async () => {
  let events, reason;
  const YT = {Player: class { constructor(_frame, options) { events = options.events; } }};
  const {facade, nodes} = player({YT, window:{YT}});
  facade.onerror = error => { reason = error; };
  facade.load(track('yaaaaaaaaaaa'), 22, false);
  await turn();
  events.onError({data:101});
  await turn();
  assert.equal(reason, 101);
  assert.equal(facade.currentTime, 22);
  assert.equal(nodes.has('muyt'), false);
});

test('a YouTube embed that never plays expires after an autoplay block', async () => {
  let events, reason;
  const deadlines = new Map();
  let nextTimer = 0;
  const YT = {Player: class {
    constructor(_frame, options) { events = options.events; }
    setVolume() {}
    unMute() {}
    loadVideoById() {}
  }};
  const {facade, nodes} = player({
    YT, window:{YT},
    setTimeout: (callback, ms) => {
      deadlines.set(++nextTimer, {callback,ms});
      return nextTimer;
    },
    clearTimeout: id => deadlines.delete(id)
  });
  facade.onerror = error => { reason = error; };
  facade.load(track('yaaaaaaaaaaa'), 22, false);
  await turn();
  events.onReady();
  await turn();
  events.onAutoplayBlocked();
  assert.equal(facade.blocked, true);
  assert.equal(reason, undefined);
  const timers = [...deadlines.values()];
  assert.equal(timers.length, 1);
  assert.equal(timers[0].ms, 12000);
  timers[0].callback();
  assert.equal(reason, 'timeout');
  assert.equal(facade.currentTime, 22);
  assert.equal(nodes.has('muyt'), false);
});

test('native autoplay rejection keeps the source for a user retry', async () => {
  const {facade, audio} = player();
  let blocks = 0;
  const errors = [];
  const play = audio.play.bind(audio);
  audio.play = () => Promise.reject(Object.assign(new Error(), {name:'NotAllowedError'}));
  facade.onblocked = () => blocks++;
  facade.onerror = reason => errors.push(reason);
  facade.load(track('a001'), 0, false);
  await turn();
  assert.equal(facade.blocked, true);
  assert.equal(blocks, 1);
  assert.deepEqual(errors, []);
  audio.play = play;
  await facade.play();
  assert.equal(facade.blocked, false);
  assert.deepEqual(audio.played, ['https://local.invalid/a001']);
});

test('a Yandex preview keeps the preview flag and starts from zero', async () => {
  const {facade, requests, audio} = player();
  const updates = [];
  facade.onsourcechange = () => updates.push(facade.preview);
  facade.load(track('x1'), 76, false);
  requests.get('x1').resolve({url:'https://local.invalid/preview',preview:true});
  await turn();
  audio.readyState = 1;
  audio.dispatchEvent(new Event('loadedmetadata'));
  assert.deepEqual(updates, [true]);
  assert.equal(facade.currentTime, 0);
});

const catalogueTrack = (id, overrides = {}) => ({id,ti:'Тихая вода',ar:'Juniper Ensemble',d:200,...overrides});

test('alternative lookup requires matching title, artist, version and duration', async () => {
  const original = catalogueTrack('yaaaaaaaaaaa');
  const exact = catalogueTrack('ybbbbbbbbbbb', {ar:'Juniper Ensemble - Topic',d:204});
  const remaster = catalogueTrack('yccccccccccc', {ti:'Тихая вода (Remaster)'});
  const cover = catalogueTrack('yddddddddddd', {v:'cover'});
  const wrongArtist = catalogueTrack('yeeeeeeeeeee', {ar:'Juniper Ensemble Tribute'});
  const wrongDuration = catalogueTrack('aOther', {d:154});
  const goodAudio = catalogueTrack('aGood', {d:201});
  const oldPreview = catalogueTrack('i123', {d:30,full:200});
  const globals = {
    Vm:{}, eg:()=>false, Qm:()=>false, Yh:()=>true,
    Dg: async (query, all) => {
      assert.equal(query, 'Juniper Ensemble Тихая вода');
      assert.equal(all, true);
      return [original, exact, remaster, cover, wrongArtist, exact];
    },
    Kh:async () => [wrongDuration, goodAudio],
  };
  const alternatives = vm.runInNewContext(code('function musicRecordingName(', 'function xh(')+'; kh',globals);
  const recovery = {tried:new Set([original.id])};
  const choices = await alternatives(original, recovery);
  assert.deepEqual(Array.from(choices, song => song.id), [exact.id, goodAudio.id]);
  const matches = vm.runInNewContext(code('function musicRecordingName(', 'async function kh(')+'; sameMusicRecording');
  assert.equal(matches(original, oldPreview), true);
  recovery.skipYoutube = true;
  assert.deepEqual(Array.from(await alternatives(original, recovery), song => song.id), [goodAudio.id]);
});

function recoveryPlayer(search) {
  const selected = catalogueTrack('yaaaaaaaaaaa');
  const notices = [];
  const loads = [];
  const recovery = {track:selected,tried:new Set()};
  const a = {
    _lt:selected, currentTime:28, requestedPaused:true,
    load(source, position, paused) { this._lt=source; loads.push({source,position,paused}); }
  };
  const Vm = {cur:selected,recovery,a};
  const onError = vm.runInNewContext(code('async function Ag(', 'function showMusicSource(')+'; Ag', {
    Vm, X:key=>key, xh:(...args)=>notices.push(args), kh:search, _g(){}
  });
  return {Vm, selected, recovery, notices, loads, onError};
}

test('recovery keeps the list selection and play intent and stops at bounded attempts', async () => {
  const candidates = ['aOne','aTwo','aThree','aFour','aFive'].map(id => catalogueTrack(id));
  let searches = 0;
  const {Vm,selected,notices,loads,onError} = recoveryPlayer(async () => {
    searches++;
    return candidates.slice();
  });
  await onError(101);
  for(let attempt=0;attempt<candidates.length;attempt++)await onError('media');
  assert.equal(searches, 1);
  assert.equal(Vm.cur, selected);
  assert.deepEqual(loads, candidates.slice(0,4).map(source => ({source,position:28,paused:true})));
  assert.equal(notices.at(-1)[1], 'next');
  assert.equal(notices.at(-1)[2], selected.id);
});

test('a provider timeout skips queued YouTube alternatives and tries another provider', async () => {
  const first = catalogueTrack('ybbbbbbbbbbb');
  const second = catalogueTrack('yccccccccccc');
  const audio = catalogueTrack('aGood');
  const {recovery,loads,onError} = recoveryPlayer(async () => [first, second, audio]);
  await onError(150);
  await onError('timeout');
  assert.equal(recovery.skipYoutube, true);
  assert.deepEqual(loads.map(({source}) => source.id), [first.id, audio.id]);
});

test('late or repeated alternative lookups cannot replace a later selection', async () => {
  const pending = deferred();
  let searches = 0;
  const {Vm,loads,onError} = recoveryPlayer(() => { searches++; return pending.promise; });
  const original = onError(150);
  await onError(150);
  Vm.cur = catalogueTrack('aNew');
  Vm.recovery = {track:Vm.cur,tried:new Set()};
  Vm.a._lt = Vm.cur;
  pending.resolve([catalogueTrack('aOld')]);
  await original;
  assert.equal(searches, 1);
  assert.deepEqual(loads, []);
});
