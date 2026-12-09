const fs=require('fs'); const { chromium } = require('playwright');
const S='/tmp/claude-0/s/224798325375/scratchpad/';
(async()=>{
 const br=await chromium.launch(); const ctx=await br.newContext({viewport:{width:1500,height:950},acceptDownloads:true}); const p=await ctx.newPage();
 const errs=[]; p.on('pageerror',e=>errs.push(e.message));
 await p.goto('file://'+S+'t683/page.html'); await p.waitForTimeout(300);
 const imp=fs.readFileSync(S+'t683/import.json','utf8');
 await p.evaluate(j=>{JSON.parse(j).forEach((x,i)=>{x.id='X'+i;x.at='2026-12-09 11:00';DB[x.id]=x});T.VEV.list=null;},imp);
 await p.click('#vev-reload'); await p.waitForTimeout(300);
 const id=await p.evaluate(()=>Object.values(DB).find(x=>x.v==='신원인팩').id);
 await p.click(`[data-vevopen="${id}"]`); await p.waitForTimeout(300);
 console.log(await p.evaluate(()=>{var c=T.vevCalc(T.VEV.cur);return [c.score,c.ans,c.reqMiss,c.grade,T.VEV.cur.old.length].join(' ')}));
 await p.click('[data-vevf="staff"]'); await p.waitForTimeout(100);
 await p.screenshot({path:S+'t683/3old.png',fullPage:true});
 const [dl]=await Promise.all([p.waitForEvent('download'),p.click('#vev-xl')]); await dl.saveAs(S+'t683/old.xlsx');
 console.log('errors',errs); await br.close();
})();
