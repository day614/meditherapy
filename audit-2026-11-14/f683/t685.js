const fs=require('fs'); const { chromium } = require('playwright');
const S='/tmp/claude-0/s/224798325375/scratchpad/';
const page=fs.readFileSync(S+'cn678/PageHtml.html','utf8');
const css=page.match(/<style>([\s\S]*?)<\/style>/)[1];
const cli=fs.readFileSync(S+'ev/client.js','utf8');
const tpl=fs.readFileSync(S+'ev/tpl.json','utf8');
const html=`<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body><main><section id="view-vev" class="pgview"></section></main>
<script>window.TPL=${tpl};window.IMP=${fs.readFileSync(S+'t683/import.json','utf8')};window.DB=(function(){var o={};IMP.forEach(function(x,i){x=JSON.parse(JSON.stringify(x));x.id='EV'+i;x.at='2026-12-09 09:00:'+(10+i);x.who=x.who||'';var b=TPL.boms.filter(function(q){return q.k===x.bom})[0];o[x.id]=x;});return o})();window.CALLS=[];
function $(id){return document.getElementById(id)} function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
window.TOASTS=[];function toast(m){TOASTS.push(m)} function busy(){} var DATA={me:'day@x',canEdit:true};
function gsr(){var ok,no;var p=new Proxy({},{get:(_,m)=>{if(m==='withSuccessHandler')return f=>{ok=f;return p};if(m==='withFailureHandler')return f=>{no=f;return p};
 return (...a)=>{CALLS.push(m);setTimeout(()=>{try{var r;
  if(m==='apiVevList')r={list:Object.values(DB).map(o=>({id:o.id,v:o.v,bom:o.bom,score:o.score,grade:o.grade,verdict:o.verdict,ans:o.ans,date:o.date,who:o.who,by:'day',at:o.at})),tplV:TPL.v};
  else if(m==='apiVevTpl')r=TPL;
  else if(m==='apiVevSave'){var x=JSON.parse(JSON.stringify(a[0]));x.id=x.id||'EV'+Object.keys(DB).length;x.at='2026-12-09 10:00:0'+Object.keys(DB).length;DB[x.id]=x;r={id:x.id,by:'day',at:x.at}}
  else if(m==='apiVevGet'){r=JSON.parse(JSON.stringify(DB[a[0]]))}
  else if(m==='apiVevDel'){delete DB[a[0]];r={ok:true}}
  ok&&ok(r)}catch(e){no&&no(e)}},10)}}});return p}
window.confirm=()=>true;window.alert=m=>TOASTS.push('ALERT '+m);
(function(){
${cli}
window.T={VEV,vevOpen,vevCalc,vevXlsx,vevDraft};
VEV.tpl=TPL;Object.values(DB).forEach(function(x){var c=vevCalc(x);x.score=Math.round(c.score*10)/10;x.grade=c.grade;x.verdict=c.verdict;x.ans=c.ans+'/'+c.total;});
})();
T.vevOpen();
</script></body></html>`;
fs.writeFileSync(S+'t683/page685.html',html);

(async()=>{
 const br=await chromium.launch(); const ctx=await br.newContext({viewport:{width:1500,height:950},acceptDownloads:true}); const p=await ctx.newPage();
 const errs=[]; p.on('pageerror',e=>errs.push(e.message));
 await p.goto('file://'+S+'t683/page685.html'); await p.waitForTimeout(500);
 await p.screenshot({path:S+'t683/5list.png'});
 console.log('groups', await p.$$eval('tbody[data-vevgq]',t=>t.map(x=>x.querySelector('.vevvn').textContent+':'+x.querySelectorAll('tr[data-vevid]').length)).then(a=>a.join(' | ')));
 await p.fill('#vev-lq','에이트'); await p.waitForTimeout(50);
 console.log('lq vis', await p.$$eval('tbody[data-vevgq]',t=>t.filter(x=>!x.hidden).length));
 await p.fill('#vev-lq','');
 // 에이트 라벨 열기 (칩)
 await p.click('tbody:has(.vevvn:text("에이트")) [data-vevopen] >> nth=0'); await p.waitForTimeout(300);
 console.log('open', await p.evaluate(()=>T.VEV.cur.v+' '+T.VEV.cur.bom), 'sib', await p.$$eval('.vevsib .vevchip',t=>t.map(x=>x.textContent)));
 await p.screenshot({path:S+'t683/6edit.png'});
 // 보기 칸 누르기
 const no=await p.$eval('tr.vevna',t=>t.dataset.vvno).catch(()=>null); console.log('na row',no);
 if(no){ await p.click(`[data-vvo="${no}|2"]`); console.log('after click', await p.evaluate(n=>JSON.stringify(T.VEV.cur.a[n]),no), await p.$eval(`[data-vvpt="${no}"]`,e=>e.textContent));
   await p.click(`[data-vvo="${no}|2"]`); console.log('toggle off', await p.evaluate(n=>JSON.stringify(T.VEV.cur.a[n]),no)); await p.click(`[data-vvo="${no}|1"]`); }
 for (const f of ['empty','staff','req','low','zero','memo','src','man']) { await p.click(`[data-vevf="${f}"]`); console.log(f, await p.$eval('#vev-fcnt',e=>e.textContent)); }
 await p.click('[data-vevf=""]'); await p.click('.vevfbar [data-vevar="F"]'); console.log('F', await p.$eval('#vev-fcnt',e=>e.textContent), await p.$$eval('tr.vevgh',t=>t.filter(x=>!x.hidden).map(x=>x.dataset.vevgh)));
 await p.click('.vevareas td[data-vevar="B"]'); console.log('B', await p.$eval('#vev-fcnt',e=>e.textContent));
 await p.click('.vevareas td[data-vevar="B"]'); console.log('B off', await p.$eval('#vev-fcnt',e=>e.textContent));
 await p.fill('#vev-q','납기'); console.log('q', await p.$eval('#vev-fcnt',e=>e.textContent)); await p.fill('#vev-q','');
 await p.click('#vev-draft'); await p.waitForTimeout(100);
 console.log('DRAFT\n'+await p.$eval('#vev-op',e=>e.value));
 await p.screenshot({path:S+'t683/7edit.png',fullPage:true});
 const [dl]=await Promise.all([p.waitForEvent('download'),p.click('.vevsib [data-vevvxl]')]); await dl.saveAs(S+'t683/vendor.xlsx'); console.log('vxl',dl.suggestedFilename());
 // 다른 평가표 추가
 await p.click('.vevsib [data-vevvadd]'); await p.waitForTimeout(200); console.log('add', await p.evaluate(()=>JSON.stringify({v:T.VEV.cur.v,id:T.VEV.cur.id})), await p.$$eval('.vevsib .vevchip',t=>t.map(x=>x.textContent)));
 // 신원인팩 옛 양식
 await p.click('#vev-back'); await p.waitForTimeout(100);
 await p.click('tbody:has(.vevvn:text("신원인팩")) [data-vevopen]'); await p.waitForTimeout(300);
 await p.click('[data-vevf="old"]'); console.log('old', await p.$eval('#vev-fcnt',e=>e.textContent));
 await p.click('[data-vevf=""]');
 await p.screenshot({path:S+'t683/8old.png'});
 console.log('errors',errs);
 await br.close();
})();
