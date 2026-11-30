import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,readFileSync,rmdirSync,unlinkSync,writeFileSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {test} from 'node:test';
import vm from 'node:vm';

const archive=readFileSync(new URL('../Fedophone-app.asar',import.meta.url));
const header=JSON.parse(archive.subarray(16,16+archive.readUInt32LE(12)));
const {offset,size}=header.files['main.js'];
const start=8+archive.readUInt32LE(4)+Number(offset);
const original=archive.subarray(start,start+size).toString();
const patch=fileURLToPath(new URL('../patches/electron-cold-start.patch',import.meta.url));
const turn=()=>new Promise(resolve=>setImmediate(resolve));

function patchedSource() {
  const dir=mkdtempSync(path.join(os.tmpdir(),'fedo-startup-'));
  const file=path.join(dir,'main.js');
  try {
    writeFileSync(file,original);
    execFileSync('git',['apply','--check',patch],{cwd:dir});
    execFileSync('git',['apply',patch],{cwd:dir});
    return readFileSync(file,'utf8');
  } finally {
    unlinkSync(file);
    rmdirSync(dir);
  }
}

function harness(source,{cached='<html>cached</html>',bundled='<html>bundled</html>'}={}) {
  const start=source.indexOf('function siteServe(');
  const end=source.indexOf('// process name',start);
  const saves=[],requests=[],signals=[];
  const loader=vm.runInNewContext(source.slice(start,end)+';siteServe',{
    require:()=>({net:{}}), URL, Response,
    ORIGINS:new Set(['https://fedophone.pages.dev']), SITE_STATIC:/.*/, siteKey:()=> 'index.html',
    MIME:{html:'text/html'},
    siteRefreshed:new Set(), path:path.posix, __dirname:'/package', app:{getPath:()=> '/data'},
    fs:{
      existsSync:file=>file.startsWith('/data')?cached!==null:bundled!==null,
      readFileSync:file=>{
        const value=file.startsWith('/data')?cached:bundled;
        if(value===null)throw new Error('missing');
        return Buffer.from(value);
      }
    },
    siteFetch:(url,timeout)=>new Promise(resolve=>requests.push({url,timeout,resolve})),
    siteSave:(key,body)=>saves.push([key,body.toString()]),
    win:{webContents:{executeJavaScript:async script=>signals.push(script)}}
  });
  return {load:()=>loader({url:'https://fedophone.pages.dev/?fv=mock',method:'GET'}),saves,requests,signals};
}

test('Electron baseline waits for Pages even when local HTML exists', async () => {
  const sample=harness(original);
  const response=sample.load();
  assert.equal(typeof response.then,'function');
  assert.equal(sample.requests[0].timeout,9000);
  sample.requests[0].resolve({ok:false});
  assert.equal(await (await response).text(),'<html>cached</html>');
});

test('Electron patch opens from disk while Pages is stalled, then saves fresh HTML once', async () => {
  const source=patchedSource();
  new vm.Script(source);
  const sample=harness(source);
  const response=sample.load();
  assert(response instanceof Response);
  assert.equal(await response.text(),'<html>cached</html>');
  assert.equal(await sample.load().text(),'<html>cached</html>');
  assert.equal(sample.requests.length,1);
  sample.requests[0].resolve({ok:true,b:Buffer.from('<html>fresh</html>')});
  await turn();
  assert.deepEqual(sample.saves,[['index.html','<html>fresh</html>']]);
  assert.equal(sample.signals.length,1);
  const firstLaunch=harness(source,{cached:null});
  assert.equal(await firstLaunch.load().text(),'<html>bundled</html>');
  const interrupted=harness(source,{cached:'<html>partial'});
  assert.equal(await interrupted.load().text(),'<html>bundled</html>');
  interrupted.requests[0].resolve({ok:true,b:Buffer.from('<html>incomplete')});
  await turn();
  assert.deepEqual(interrupted.saves,[]);
});
