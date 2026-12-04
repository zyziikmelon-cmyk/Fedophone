import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import vm from 'node:vm';

const read = name => readFileSync(new URL('../' + name, import.meta.url));
const page = read('index.html').toString();
const manifest = JSON.parse(read('version.json'));
const installed = /id="ab-site">v(\d+)/.exec(page)[1];
const script = page.slice(page.indexOf('// Release UI.'), page.indexOf(';const ly='));
const turn = () => new Promise(resolve => setImmediate(resolve));

function setup(options = {}) {
  const nodes = new Map(), requests = [], reloads = [], prompts = [], opens = [];
  const settings = {lang:options.lang || 'en'};
  const storage = new Map();
  const node = id => {
    if (!nodes.has(id)) nodes.set(id, {
      hidden:true, textContent:id === 'ab-site' ? 'v' + installed : '', children:[],
      firstElementChild:{style:{}},
      replaceChildren(...children) { this.children = children; }
    });
    return nodes.get(id);
  };
  const window = {open:(...args) => opens.push(args)};
  const fake = vm.createContext({
    window, e:node, p:settings, Va:false, im:{on:false}, ty:options.desktop || null,
    URL, AbortController, X:key => key, ee:(key, values) => key.replace(/\{([a-z])\}/g, (_, name) => values[name]),
    document:{
      body:{classList:{contains: key => key === 'inapp' && !!options.installed}},
      createElement:() => ({}), addEventListener() {}
    }, g() {},
    sessionStorage:{getItem:key => storage.get(key), setItem:(key, value) => storage.set(key, value)},
    location:{
      href:'https://fedophone.pages.dev/?room=preserve#invite',
      reload:() => reloads.push('reload'),
      replace:url => reloads.push(new URL(url))
    },
    confirm:message => { prompts.push(message); return options.confirm ?? false; },
    setTimeout:() => 1, setInterval:() => 1, clearTimeout() {},
    fetch:(url, options) => new Promise(resolve => requests.push({url, options, resolve}))
  });
  vm.runInContext(script, fake);
  const respond = (data, ok = true) => requests.at(-1).resolve({ok,json:async () => data});
  return {node, settings, fake, requests, reloads, prompts, opens, storage, respond, check:() => window.fedoSiteUpdated()};
}

test('release manifest, rendered interface and service worker agree on the web build', () => {
  assert.equal(installed, manifest.web.version);
  assert(installed > 97);
  assert.equal(/fedophone-v(\d+)/.exec(read('sw.js').toString())[1], installed);
  const nativeName = new URL(manifest.app.url).pathname.split('/').pop();
  for (const [name, artifact] of [['Fedophone-Setup-x64.exe', manifest], [nativeName, manifest.app]]) {
    const bytes = read(name);
    assert.equal(bytes.length, artifact.size);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), artifact.sha256);
  }
});

test('indexable home has consistent canonical URL and visible brand aliases', () => {
  const canonical = /<link rel="canonical" href="([^"]+)"/.exec(page)[1];
  const data = JSON.parse(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(page)[1]);
  assert.equal(data['@type'], 'WebSite');
  assert.equal(data.url, canonical);
  assert.equal(data.name, 'Fedophone');
  const welcome = page.match(/<h1>Fedophone<\/h1>\s*<p class="wsub">([^\n]+)/)[1];
  for (const alias of data.alternateName) {
    assert(welcome.includes(alias));
    assert(page.match(/<title>([^<]+)/)[1].includes(alias));
  }
  assert(read('sitemap.xml').toString().includes('<loc>' + canonical + '</loc>'));
  assert(read('robots.txt').toString().includes('Sitemap: ' + canonical + 'sitemap.xml'));
});

test('web manual check and background check share a fresh manifest request', async () => {
  const app = setup();
  const background = app.check();
  const manual = app.node('ab-chk').onclick();
  assert.equal(app.requests.length, 1);
  assert.match(app.requests[0].url, /^version\.json\?t=\d+$/);
  assert.equal(app.requests[0].options.cache, 'no-store');
  assert.equal(app.node('ab-chk').disabled, true);
  app.respond(manifest);
  await Promise.all([background, manual]);
  assert.equal(app.node('ab-last').textContent, 'v' + installed);
  assert.equal(app.node('ab-go').hidden, true);
  assert.equal(app.node('upd').hidden, true);
  assert.equal(app.node('ab-chk').disabled, false);
});

test('an installed app can defer newer web builds without hiding the About action', async () => {
  const app = setup({installed:true});
  const next = String(Number(installed) + 1);
  const release = {web:{version:next, notes:['Русский'], notes_en:['<b>Literal note</b>']}};
  let pending = app.check();
  app.respond(release);
  await pending;
  assert.equal(app.node('upd').hidden, false);
  assert.equal(app.node('uver').textContent, 'Интерфейс v' + next);
  assert.equal(app.node('unotes').children[0].textContent, '<b>Literal note</b>');
  app.node('ulater').onclick();
  assert.equal(app.node('upd').hidden, true);
  assert.equal(app.storage.get('fp-web-update-dismissed'), next);
  pending = app.node('ab-chk').onclick();
  app.respond(release);
  await pending;
  assert.equal(app.node('upd').hidden, true);
  assert.equal(app.node('ab-go').hidden, false);
  app.fake.im.on = true;
  app.node('ab-go').onclick();
  assert.equal(app.prompts.length, 1);
  assert.equal(app.reloads.length, 0);
  app.fake.im.on = false;
  app.node('ab-go').onclick();
  assert.deepEqual(app.reloads, ['reload']);
  pending = app.check();
  app.respond({web:{...release.web, version:Number(next) + 1}});
  await pending;
  assert.equal(app.node('upd').hidden, false);
});

test('the website keeps the update banner and announcement hidden for a newer build', async () => {
  const app = setup();
  const next = Number(installed) + 1;
  const pending = app.check();
  app.respond({web:{version:next}});
  await pending;
  assert.equal(app.node('upd').hidden, true);
  assert.equal(app.node('update-announcement').textContent, '');
  assert.equal(app.node('ab-last').textContent, 'v' + next);
  assert.equal(app.node('ab-go').hidden, false);
});

test('missing manifest metadata and failed checks do not report an up-to-date build', async () => {
  const app = setup();
  let pending = app.check();
  app.respond({version:manifest.version, app:manifest.app});
  await pending;
  assert.equal(app.node('ab-last').textContent, '—');
  assert.equal(app.node('ab-native-last').textContent, manifest.app.version);
  assert.equal(app.node('upd').hidden, true);
  assert.match(app.node('ab-ut').textContent, /Не удалось/);
  pending = app.node('ab-chk').onclick();
  app.respond(null, false);
  await pending;
  assert.match(app.node('ab-ut').textContent, /Не удалось/);
  assert.equal(app.node('ab-chk').disabled, false);
});

test('Electron can refresh the web interface and separately use its native updater', async () => {
  let event, checked = 0, started = 0, cancelled = 0;
  const desktop = {
    version:async () => '1.6.4',
    checkUpdate:async () => { checked++; return null; },
    onUpdate:callback => { event = callback; },
    openUpdate:() => { started++; },
    cancelUpdate:() => { cancelled++; }
  };
  const app = setup({desktop});
  const pending = app.node('ab-chk').onclick();
  app.respond({...manifest, web:{version:Number(installed) + 1}});
  await pending;
  await turn();
  assert.equal(checked, 1);
  assert.equal(app.node('ab-desk').textContent, '1.6.4');
  assert.equal(app.node('ab-native-last').textContent, manifest.app.version);
  app.node('uget').onclick();
  assert.equal(app.reloads[0].searchParams.get('room'), 'preserve');
  assert.match(app.reloads[0].searchParams.get('t'), /^\d+$/);
  assert.equal(app.reloads[0].hash, '#invite');
  assert.equal(started, 0);
  event({version:manifest.app.version, notes:['Заметка']});
  assert.equal(app.node('uver').textContent, 'Fedophone ' + manifest.app.version);
  app.node('uget').onclick();
  assert.equal(started, 1);
  event({version:manifest.app.version, state:'downloading', percent:37});
  assert.equal(app.node('ubar').firstElementChild.style.width, '37%');
  app.node('ulater').onclick();
  assert.equal(cancelled, 1);
  event({version:manifest.app.version, state:'failed'});
  assert.equal(app.node('ab-native-go').disabled, false);
  app.node('ulater').onclick();
  assert.equal(app.node('uver').textContent, 'Интерфейс v' + (Number(installed) + 1));
});

test('an older Windows bridge gets the installer link only for a newer installer manifest', async () => {
  const app = setup({desktop:{version:async () => '1.6.1'}});
  const pending = app.check();
  app.respond(manifest);
  await pending;
  assert.equal(app.node('uver').textContent, 'Fedophone ' + manifest.version);
  app.node('uget').onclick();
  assert.deepEqual(app.opens, [[manifest.url, '_blank', 'noopener']]);
});
