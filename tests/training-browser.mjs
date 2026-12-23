import assert from 'node:assert/strict';
import {test} from 'node:test';
import {chromium} from 'playwright';
import {preview} from 'vite';
import {readFile} from 'node:fs/promises';

test('Synthetic cloze and vocabulary training', async t=>{
 const server=await preview({preview:{host:'127.0.0.1',port:0,strictPort:true}});
 t.after(()=>server.close());
 const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined});
 t.after(()=>browser.close());
 const key='lyricsTrainer.songs.v1';
 const lines=['La bruma','Canto luz clara','Otra linea final','Vuelve mi voz','Dulce noche calma','Suenan las notas'];
 const vocabulary=[{word:'ausente'},{word:'bruma',translation:'mist'},{word:'vacio',translation:'  ',explanation:'  '},{word:'luz',translation:'  ',explanation:'light'},{word:'canto',translation:'song'}];
 async function session(settings,vocab,fn){
  const createdAt='2026-01-01T00:00:00Z';
  const fixture={songSets:[{id:'synthetic-set',name:'Synthetic set',createdAt,songs:[{id:'synthetic-song',title:'Synthetic song',lines,createdAt,vocabulary:vocab}]}],currentSetId:'synthetic-set',currentSongId:'synthetic-song'};
  const context=await browser.newContext({acceptDownloads:true});
  try{
   const page=await context.newPage();page.setDefaultTimeout(5000);
   const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.addInitScript(({key,fixture,settings})=>{localStorage.setItem(key,JSON.stringify(fixture));localStorage.setItem('lyricsTrainer.settings.v1',JSON.stringify({uiLang:'en',order:'sequence',...settings}));},{key,fixture,settings});
   await page.goto('http://127.0.0.1:'+server.httpServer.address().port+'/');
   await page.getByRole('tab',{name:'Training',exact:true}).click();
   await page.locator('.trainer .song-header').waitFor();
   await fn(page);
   assert.deepEqual(errors,[]);
  }finally{await context.close();}
 }
 const score=p=>p.locator('.stats .stat .value').first().innerText();
 // Read only what isn't filled, in the original order; fixtures use unique words.
 async function missingWords(p,line){const displayed=await p.locator('.cloze-line').innerText();return line.split(' ').filter(w=>!displayed.includes(w));}
 async function type(p,answer){await p.locator('.mode-content input').fill(answer);await p.getByRole('button',{name:'Check',exact:true}).click();}
 async function waitPrompt(p,line){await p.locator('.prompt .line').filter({hasText:line}).waitFor();}
 await t.test('single typed blank: wrong, locked, retry, correct and progression',()=>session({mode:'cloze',clozeInput:'type',clozeStartMissing:1},vocabulary,async p=>{
  const words=await missingWords(p,lines[1]);assert.equal(words.length,1);
  await type(p,'incorrect');assert.equal(await score(p),'0 / 1');
  assert.equal(await p.getByRole('button',{name:'Check',exact:true}).isDisabled(),true);
  assert.match(await p.locator('.feedback-row').innerText(),new RegExp(words[0]));
  await p.getByRole('button',{name:'Try again',exact:true}).click();
  assert.equal(await p.locator('.answer').count(),0);
  assert.equal(await score(p),'0 / 1');
  await type(p,words.join(' '));assert.equal(await score(p),'1 / 2');
  assert.match(await p.locator('.cloze-line').innerText(),new RegExp(words[0]));
  for(let i=2;i<=4;i++){await waitPrompt(p,lines[i-1]);await type(p,(await missingWords(p,lines[i])).join(' '));}
  assert.equal(await score(p),'4 / 5');
  await waitPrompt(p,lines[4]);assert.equal(await p.locator('.blank-btn').count(),2);
 }));
 await t.test('multi typed blanks require all words in order; one score per submission',()=>session({mode:'cloze',clozeInput:'type',clozeStartMissing:2},vocabulary,async p=>{
  const words=await missingWords(p,lines[1]);assert.equal(words.length,2);
  await type(p,[...words].reverse().join(' '));assert.equal(await score(p),'0 / 1');
  await p.getByRole('button',{name:'Try again',exact:true}).click();
  await type(p,words.join(' '));assert.equal(await score(p),'1 / 2');
  assert.equal(await p.locator('.blank-btn.filled').count(),2);
  await waitPrompt(p,lines[1]);
 }));
 await t.test('choice cloze scores a completed line, not each blank',()=>session({mode:'cloze',clozeInput:'choice',clozeStartMissing:2,showClozeTarget:'on'},vocabulary,async p=>{
  for(let i=0;i<2;i++){
   const word=await p.locator('.mode-content .field input').inputValue();
   await p.getByRole('button',{name:word,exact:true}).click();
   assert.equal(await score(p),i===0?'0 / 0':'1 / 1');
  }
  await waitPrompt(p,lines[1]);
 }));
 await t.test('incomplete vocabulary never contributes blank choices or score; usable entries progress',()=>session({mode:'vocabulary'},vocabulary,async p=>{
  const word=p.locator('.word-display');assert.equal(await word.innerText(),'bruma');
  const choices=await p.locator('.mode-content button.choice').allTextContents();
  assert.deepEqual(choices.map(s=>s.trim()).sort(),['light','mist','song']);
  await p.getByRole('button',{name:'mist',exact:true}).click();assert.equal(await score(p),'1 / 1');
  await word.filter({hasText:'luz'}).waitFor();
  await p.getByRole('button',{name:'light',exact:true}).click();assert.equal(await score(p),'2 / 2');
  await word.filter({hasText:'canto'}).waitFor();
  await p.getByRole('tab',{name:'Songs',exact:true}).click();
  const dl=p.waitForEvent('download');await p.getByRole('button',{name:'Export songs JSON',exact:true}).click();
  const data=JSON.parse((await readFile(await (await dl).path(),'utf8')).replace(/^\uFEFF/,''));
  assert.deepEqual(data.songSets[0].songs[0].vocabulary,vocabulary);
 }));
 await t.test('only incomplete vocabulary presents explicit empty state',()=>session({mode:'vocabulary'},vocabulary.filter(w=>['ausente','vacio'].includes(w.word)),async p=>{
  assert.match(await p.locator('.mode-content').innerText(),/No usable vocabulary meanings/);
  assert.equal(await p.locator('.mode-content button.choice').count(),0);
  assert.equal(await score(p),'0 / 0');
 }));
});
