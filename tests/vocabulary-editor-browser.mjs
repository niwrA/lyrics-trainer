import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {test} from 'node:test';
import {chromium} from 'playwright';
import {preview} from 'vite';

const key='lyricsTrainer.songs.v1';
const original={word:'bruma',translation:'mist',explanation:'original note'};
const changed={word:'draft only',translation:'draft translation',explanation:'draft note'};
const saved={word:'saved word',translation:'saved translation',explanation:'saved note'};
const createdAt='2026-01-01T00:00:00Z';
const fixture={songSets:[{id:'synthetic-set',name:'Synthetic set',createdAt,songs:[{id:'synthetic-song',title:'Synthetic song',lines:['La bruma','Otra linea'],createdAt,vocabulary:[original]}]}],currentSetId:'synthetic-set',currentSongId:'synthetic-song'};

test('Cancel and Close leave vocabulary drafts out of storage, export and reload; Save persists',async t=>{
 const server=await preview({preview:{host:'127.0.0.1',port:0,strictPort:true}});
 t.after(()=>server.close());
 const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined});
 t.after(()=>browser.close());
 for(const dismiss of ['cancel','close'])await t.test(dismiss,async()=>{
  const context=await browser.newContext({acceptDownloads:true});
  try{
   const page=await context.newPage();
   // An isolated browser profile uses only synthetic data. Never load a user's library.
   await page.addInitScript(({key,fixture})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(fixture));},{key,fixture});
   const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.goto('http://127.0.0.1:'+server.httpServer.address().port+'/');
   await page.getByRole('tab',{name:'Songs',exact:true}).click();
   const row=page.locator('.song-row').filter({hasText:'Synthetic song'});
   const open=()=>row.getByRole('button',{name:'Edit',exact:true}).click();
   const inputs=page.locator('.vocabulary-list .vocab-item-row .vocab-input');
   const edit=async value=>{await inputs.nth(0).fill(value.word);await inputs.nth(1).fill(value.translation);await inputs.nth(2).fill(value.explanation);};
   const readDraft=async()=>({word:await inputs.nth(0).inputValue(),translation:await inputs.nth(1).inputValue(),explanation:await inputs.nth(2).inputValue()});
   const stored=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)).songSets[0].songs[0].vocabulary[0],key);
   const exported=async()=>{
    const dl=page.waitForEvent('download');await page.getByRole('button',{name:'Export songs JSON',exact:true}).click();
    const content=await readFile(await (await dl).path(),'utf8');return JSON.parse(content.replace(/^\uFEFF/,'')).songSets[0].songs[0].vocabulary[0];
   };
   await open();await edit(changed);
   if(dismiss==='cancel')await page.locator('.modal-footer').getByRole('button',{name:'Cancel',exact:true}).click();else await page.locator('.modal-header .close-btn').click();
   await page.locator('.visual-editor').waitFor({state:'hidden'});
   assert.deepEqual(await stored(),original,'cancelled edits never reach local storage');
   assert.deepEqual(await exported(),original,'cancelled edits never reach portable export');
   await page.reload();await page.getByRole('tab',{name:'Songs',exact:true}).click();await open();
   assert.deepEqual(await readDraft(),original,'reopening after reload retains saved vocabulary');
   await edit(saved);await page.getByRole('button',{name:'Save changes',exact:true}).click();await page.locator('.visual-editor').waitFor({state:'hidden'});
   assert.deepEqual(await exported(),saved,'positive control: explicit Save persists');
   await page.reload();await page.getByRole('tab',{name:'Songs',exact:true}).click();await open();
   assert.deepEqual(await readDraft(),saved);assert.deepEqual(errors,[]);
  }finally{await context.close();}
 });
});
