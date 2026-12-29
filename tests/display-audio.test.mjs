import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import vm from 'node:vm';

const page = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const start = page.indexOf('function displayAudioTrack(');
const end = page.indexOf('async function requestDisplayStream(', start);
assert(start >= 0 && end > start);
const selection = new vm.Script(page.slice(start, end) + '\nsafeDisplayAudio');

async function check({surface='monitor', scope='system', desktop, supported=true,
  isolated=false, apply='accept'} = {}) {
  const navigator = {userAgent: 'Windows NT 10.0 Chrome/154.0' + (desktop ? ' Electron/' + desktop : ''),
    mediaDevices: {getSupportedConstraints: () => ({restrictOwnAudio:supported})}};
  const decide = selection.runInNewContext({window:{fedoDesktop:!!desktop},navigator});
  let requests = 0;
  const track = {readyState:'live', getSettings:() => ({restrictOwnAudio:isolated}),
    async applyConstraints(value) {
      assert.equal(value.restrictOwnAudio.exact,true);
      requests++;
      if (apply === 'reject') throw Error('Unsupported source');
      isolated = apply === 'accept';
    }};
  const stream = {getAudioTracks:() => [track],
    getVideoTracks:() => [{getSettings:() => ({displaySurface:surface})}]};
  return [await decide(stream,scope), requests];
}

test('system capture requests exclusion and checks the actual result', async () => {
  assert.deepEqual(await check(), [true,1]);
  assert.deepEqual(await check({isolated:true}), [true,0]);
  assert.deepEqual(await check({apply:'ignore'}), [false,1]);
  assert.deepEqual(await check({apply:'reject'}), [false,1]);
  assert.deepEqual(await check({supported:false}), [false,0]);
  assert.deepEqual(await check({surface:'window',scope:'source'}), [true,1]);
  assert.deepEqual(await check({scope:'source'}), [false,0]);
  assert.deepEqual(await check({surface:'unknown',isolated:true}), [false,0]);
});

test('Windows native capture refuses the affected runtime despite reported settings', async () => {
  for (const desktop of ['39.8.10','43.3.9','unknown']) {
    assert.deepEqual(await check({desktop,isolated:true}), [false,0]);
  }
  assert.deepEqual(await check({desktop:'43.4.0'}), [true,1]);
  assert.deepEqual(await check({desktop:'44.0.0',apply:'reject'}), [false,1]);
});

test('capture of a separate Chrome tab works independently of system loopback', async () => {
  assert.deepEqual(await check({surface:'browser',supported:false}), [true,0]);
});
