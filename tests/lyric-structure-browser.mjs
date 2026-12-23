import assert from 'node:assert/strict';
import {test} from 'node:test';
import {chromium} from 'playwright';
import {preview} from 'vite';
import {readFile} from 'node:fs/promises';

test('Preserve lyric occurrences, stanza breaks and canonical Unicode',async t=>{
 const server=await preview({preview:{host:'127.0.0.1',port:0,strictPort:true}});
 t.after(()=>server.close());
 const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined});
 t.after(()=>browser.close());
 const key='lyricsTrainer.songs.v1';
 const createdAt='2026-01-01T00:00:00Z';
 const nfc='canción mañana', nfd=nfc.normalize('NFD');
 const lines=['Repite la voz','Repite la voz','','  ',nfd,'Fin'];
 async function session(settings,source,fn){
  const fixture={songSets:[{id:'synthetic-set',name:'Synthetic set',createdAt,songs:[{id:'synthetic-song',title:'Synthetic song',lines:source,createdAt}]}],currentSetId:'synthetic-set',currentSongId:'synthetic-song'};
  const context=await browser.newContext({acceptDownloads:true});
  try{
   const p=await context.newPage();p.setDefaultTimeout(5000);
   const errors=[];p.on('pageerror',e=>errors.push(e.message));
   await p.addInitScript(({key,fixture,settings})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(fixture));if(!localStorage.getItem('lyricsTrainer.settings.v1'))localStorage.setItem('lyricsTrainer.settings.v1',JSON.stringify({uiLang:'en',order:'sequence',...settings}));},{key,fixture,settings});
   await p.goto('http://127.0.0.1:'+server.httpServer.address().port+'/');
   await fn(p);
   assert.deepEqual(errors,[]);
  }finally{await context.close();}
 }
 async function exportSongs(p){const dl=p.waitForEvent('download');await p.getByRole('button',{name:'Export songs JSON',exact:true}).click();return JSON.parse((await readFile(await (await dl).path(),'utf8')).replace(/^\uFEFF/,'')).songSets[0].songs;}
 const songRow=(p,title)=>p.locator('.song-row').filter({hasText:title});
 const train=p=>p.getByRole('tab',{name:'Training',exact:true}).click();
 const score=p=>p.locator('.stats .stat .value').first().innerText();
 const waitPrompt=(p,line)=>p.locator('.prompt .line').filter({hasText:line}).waitFor();
 const choose=(p,line)=>p.locator('.mode-content button.choice').filter({hasText:line}).click();
 async function type(p,answer){await p.locator('.mode-content input').fill(answer);await p.getByRole('button',{name:'Check',exact:true}).click();}
 await t.test('paste, JSON import, visual edit, export and reload preserve exact line array',()=>session({},['Uno','Dos'],async p=>{
  await p.getByRole('tab',{name:'Songs',exact:true}).click();
  await p.getByRole('button',{name:'Paste lyrics',exact:true}).click();
  await p.locator('.panel input').first().fill('Pasted repeats');
  await p.locator('.panel textarea').fill(lines.join('\n'));
  await p.getByRole('button',{name:'Add to library',exact:true}).click();
  await p.getByRole('tab',{name:'Songs',exact:true}).click();
  assert.deepEqual((await exportSongs(p)).find(s=>s.title==='Pasted repeats').lines,lines);
  const imported=['Uno','Uno','','Dos','Tres',''];
  await p.getByRole('button',{name:'JSON import',exact:true}).click();
  await p.locator('.panel textarea').fill(JSON.stringify([{id:'imported',title:'Imported repeats',lines:imported,createdAt}]));
  await p.getByRole('button',{name:'Import',exact:true}).click();
  await p.getByRole('button',{name:'Export songs JSON',exact:true}).waitFor();
  assert.deepEqual((await exportSongs(p)).find(s=>s.id==='imported').lines,imported);
  // A title-only edit does not touch the exact original lyrics.
  await songRow(p,'Imported repeats').getByRole('button',{name:'Edit',exact:true}).click();
  assert.equal(await p.locator('.lyrics-editor').inputValue(),imported.join('\n'));
  await p.getByRole('button',{name:'Save changes',exact:true}).click();
  await p.locator('.visual-editor').waitFor({state:'hidden'});
  assert.deepEqual((await exportSongs(p)).find(s=>s.id==='imported').lines,imported);
  // Intentional edit preserves submitted repeats and explicit blank lines.
  await songRow(p,'Imported repeats').getByRole('button',{name:'Edit',exact:true}).click();
  await p.locator('.lyrics-editor').fill(lines.join('\n'));
  await p.getByRole('button',{name:'Save changes',exact:true}).click();
  await p.locator('.visual-editor').waitFor({state:'hidden'});
  await p.reload();await p.getByRole('tab',{name:'Songs',exact:true}).click();
  assert.deepEqual((await exportSongs(p)).find(s=>s.id==='imported').lines,lines);
  await songRow(p,'Imported repeats').getByRole('button',{name:'Edit',exact:true}).click();
  assert.equal(await p.locator('.lyrics-editor').inputValue(),lines.join('\n'));
 }));
 await t.test('next-line sequence preserves repeated occurrence and skips stanza separators',()=>session({mode:'nextLine'},lines,async p=>{
  await train(p);await waitPrompt(p,lines[0]);await choose(p,lines[1]);assert.equal(await score(p),'1 / 1');
  // Same heading in the next round, but a distinct occurrence has a different answer.
  await p.locator('.feedback-row').waitFor({state:'hidden'});
  await waitPrompt(p,lines[1]);await choose(p,nfd);assert.equal(await score(p),'2 / 2');
  await waitPrompt(p,nfd);await choose(p,'Fin');assert.equal(await score(p),'3 / 3');
 }));
 for(const mode of ['strict','basic','punct'])await t.test('typed current/next line canonical equivalence: '+mode,()=>session({mode:'type',normalize:mode},['Inicio','',nfd,'Fin'],async p=>{
  await train(p);await waitPrompt(p,'Inicio');await type(p,'cancion manana');assert.equal(await score(p),'0 / 1');
  await p.getByRole('button',{name:'Try again',exact:true}).click();await type(p,nfc);assert.equal(await score(p),'1 / 2');
  await waitPrompt(p,nfd);await type(p,'Fin');assert.equal(await score(p),'2 / 3');
 }));
 await t.test('cloze keeps decomposed accents and tildes within full original tokens',()=>session({mode:'cloze',clozeInput:'type',clozeStartMissing:2,normalize:'strict'},['Inicio','',nfd,'Fin'],async p=>{
  await train(p);await waitPrompt(p,'Inicio');assert.equal(await p.locator('.blank-btn').count(),2);
  await type(p,nfc);assert.equal(await score(p),'1 / 1');
  assert.deepEqual(await p.locator('.blank-btn.filled').allTextContents(),nfd.split(' '));
  await waitPrompt(p,nfd);
 }));
 await t.test('legacy songs with no separators remain trainable, including final current line',()=>session({mode:'type',typeTarget:'currentLine'},['Uno','Dos'],async p=>{
  await train(p);await waitPrompt(p,'Uno');await type(p,'Uno');assert.equal(await score(p),'1 / 1');
  await waitPrompt(p,'Dos');await type(p,'Dos');assert.equal(await score(p),'2 / 2');
 }));
});
