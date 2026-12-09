const fs=require('fs'); const { chromium } = require('playwright');
const S='/tmp/claude-0/s/224798325375/scratchpad/';
const page=fs.readFileSync(S+'cn678/PageHtml.html','utf8');
const css=page.match(/<style>([\s\S]*?)<\/style>/)[1];
const cli=fs.readFileSync(S+'ev/client.js','utf8');
const tpl=fs.readFileSync(S+'ev/tpl.json','utf8');
const html=`<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body><main><section id="view-vev" class="pgview"></section></main>
<script>window.TPL=${tpl};window.DB={};window.CALLS=[];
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
window.T={VEV,vevOpen,vevCalc,vevXlsx};
})();
T.vevOpen();
</script></body></html>`;
fs.writeFileSync(S+'t683/page.html',html);
(async()=>{
 const br=await chromium.launch(); const ctx=await br.newContext({viewport:{width:1500,height:950},acceptDownloads:true}); const p=await ctx.newPage();
 const errs=[]; p.on('pageerror',e=>errs.push(e.message));
 await p.goto('file://'+S+'t683/page.html'); await p.waitForTimeout(400);
 await p.screenshot({path:S+'t683/0list.png'});
 // 1) 평가표 파일(업체 사본들) 올리기 → 고르기 창
 await p.setInputFiles('#vev-file', S+'ev/in/eval.xlsx'); await p.waitForTimeout(3500);
 const pick=await p.$$eval('#vevpick tbody tr',trs=>trs.map(t=>t.innerText.replace(/\s+/g,' ')));
 console.log('pick rows',pick.length, pick.slice(0,3));
 // 모래 하나 고르기
 const idx=pick.findIndex(r=>r.includes('(모래)'));
 await p.check(`[data-vpi="${idx}"]`); await p.click('#vevpick-go'); await p.waitForTimeout(400);
 const st=await p.evaluate(()=>{var c=T.vevCalc(T.VEV.cur);return {v:T.VEV.cur.v,bom:T.VEV.cur.bom,score:c.score,ans:c.ans,grade:c.grade,req:c.reqMiss,areas:c.areas.map(a=>a.got)}});
 console.log('moraе',JSON.stringify(st)); console.log('toast',await p.evaluate(()=>TOASTS.slice(-1)[0]));
 await p.screenshot({path:S+'t683/1edit.png',fullPage:false});
 // 담당자 항목만
 await p.click('[data-vevf="staff"]'); await p.waitForTimeout(100);
 console.log('staff rows', await p.$$eval('.vevt tbody tr',t=>t.map(x=>x.dataset.vvno)));
 await p.selectOption('[data-vva="29"]','2'); await p.fill('[data-vvm="29"]','비딩 2위');
 await p.click('[data-vevf=""]');
 await p.fill('#vev-op','종합 의견 테스트\n두 줄');
 await p.click('#vev-save'); await p.waitForTimeout(200);
 console.log('saved', await p.evaluate(()=>JSON.stringify(Object.values(DB).map(x=>[x.id,x.v,x.score,x.grade,x.ans,Object.keys(x.a).length,x.a['29']]))));
 const [dl]=await Promise.all([p.waitForEvent('download'),p.click('#vev-xl')]); await dl.saveAs(S+'t683/out.xlsx'); console.log('xlsx',dl.suggestedFilename());
 await p.click('#vev-back'); await p.waitForTimeout(200);
 // 2) 빈 설문지 올리기(설문 양식) 
 await p.click('#vev-new'); await p.waitForTimeout(100);
 await p.setInputFiles('#vev-file', S+'ev/in/survey.xlsx'); await p.waitForTimeout(2500);
 console.log('survey', await p.evaluate(()=>{var C=T.VEV.cur;return C?JSON.stringify({bom:C.bom,v:C.v,n:Object.keys(C.a).length,a40:C.a[40]}):'none'}), await p.evaluate(()=>TOASTS.slice(-2)));
 const pk2=await p.$$eval('#vevpick tbody tr',trs=>trs.map(t=>t.innerText.replace(/\s+/g,' '))).catch(()=>[]); console.log('survey pick',pk2);
 await p.evaluate(()=>{var d=document.getElementById('vevpick'); if(d) d.remove(); T.VEV.cur=null; T.VEV.dirty=false;});
 // 3) 여러 개 한꺼번에
 await p.evaluate(()=>{T.vevOpen()}); await p.waitForTimeout(100);
 await p.setInputFiles('#vev-file', S+'ev/in/eval.xlsx'); await p.waitForTimeout(3500);
 await p.check('#vevpick-all'); await p.click('#vevpick-go'); await p.waitForTimeout(1500);
 console.log('many', await p.evaluate(()=>JSON.stringify(Object.values(DB).map(x=>[x.v,x.bom.slice(0,6),x.score,x.grade,x.ans]))), await p.evaluate(()=>TOASTS.slice(-1)));
 await p.screenshot({path:S+'t683/2list.png'});
 console.log('errors',errs);
 await br.close();
})();
