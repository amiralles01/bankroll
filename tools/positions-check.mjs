// Run with Node and Playwright Chromium installed: node tools/positions-check.mjs
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const browser=await chromium.launch();
try {
  const p=await browser.newPage();
  const errors=[];
  p.on('pageerror',e=>{if(!e.message.includes('www.gstatic.com/firebasejs/'))errors.push(e.message)});
  await p.route('**/*',r=>r.request().url().startsWith('file:')?r.continue():r.abort());
  await p.goto(new URL('../index.html',import.meta.url).href);
  await p.evaluate(()=>{
    D.casas=['Norte','Sur'].map((name,id)=>({name,id:id+1,amount:500,history:[]}));
    D.normals=[];
    D.bets=[{id:1,date:todayLocalISO(),status:'pending',event:'A & B',mid:1,totalStake:100,
      legs:['Norte','Sur'].map(house=>({house,stake:50,odd:2.1,minReturn:105}))}];
    authScreen.classList.add('hidden');
    appRoot.classList.add('ready');
    navTo('profit:dash');
  });
  const play=()=>p.evaluate(()=>bankrollParts().play);
  assert.equal(await play(),100);
  assert.equal(await p.locator('#pv .pv-inspect>div').count(),3);
  assert.match(await p.locator('#pv .pv-inspect').innerText(),/110,00/);
  for(const width of [320,360,390,430,768,820,1024,1280,1440,1920,2560]){
    await p.setViewportSize({width,height:900});
    await p.evaluate(()=>document.fonts.ready);
    assert.ok(await p.evaluate(()=>pgBody.scrollWidth<=pgBody.clientWidth),'overflow at '+width);
  }
  await p.evaluate(()=>{
    D.bets[0].coPart=[45,null];
    D.normals=[{id:2,house:'Norte',type:'Freebet',date:todayLocalISO(),stake:20,status:'pending',odd:2}];
    renderDash();
  });
  assert.equal(await play(),50);
  assert.match(await p.locator('#pv').innerText(),/0,00/);
  await p.evaluate(()=>{
    D.normals=Array.from({length:6},(_,i)=>({id:9+i,house:'Norte',date:todayLocalISO(),stake:10,status:'pending',odd:2,event:'Partido '+i}));
    renderDash();
  });
  await p.click('#pv [data-shift="1"]');
  assert.match(await p.locator('.pv-pager').innerText(),/4–6/);
  await p.locator('[data-position="1"]').press('Enter');
  assert.equal(await p.locator('[data-position="1"]').getAttribute('aria-pressed'),'true');
  await p.evaluate(()=>{D.normals=[];D.bets=[];renderDash()});
  assert.equal(await p.locator('#pv').count(),0);
  assert.deepEqual(errors,[]);
  console.log('OK: positions, scenarios, widths, partial cashout, freebet, paging and keyboard');
} finally { await browser.close(); }
