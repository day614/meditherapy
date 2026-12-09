const fs=require('fs'); const { chromium } = require('playwright');
const S='/tmp/claude-0/s/224798325375/scratchpad/';
(async()=>{
 const br=await chromium.launch(); const p=await br.newPage();
 await p.goto('file://'+S+'t683/page.html'); await p.waitForTimeout(300);
 await p.setInputFiles('#vev-file', S+'ev/in/eval.xlsx'); await p.waitForTimeout(3500);
 await p.check('#vevpick-all'); await p.click('#vevpick-go'); await p.waitForTimeout(2000);
 const db=await p.evaluate(()=>Object.values(DB));
 db.forEach(x=>{delete x.id;delete x.at;delete x.base; x.file='BOM별_협력사_평가표-7.xlsx · '+x.src;});
 fs.writeFileSync(S+'t683/import.json',JSON.stringify(db));
 console.log(db.length, db.map(x=>[x.v,x.src,x.score,x.grade,x.ans,x.date,x.who,(x.old||[]).join(',')].join('|')).join('\n'), JSON.stringify(db).length);
 await br.close();
})();
