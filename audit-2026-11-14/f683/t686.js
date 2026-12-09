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
  else if(m==='apiVevVendorSave'){window.VEND=window.VEND||{};VEND[a[0].vk]={v:a[0].v,op:a[0].op,by:'day',at:'2026-12-09 11:00:00'};r={vk:a[0].vk,by:'day',at:'2026-12-09 11:00:00'}}
  else if(m==='apiVevDel'){delete DB[a[0]];r={ok:true}}
  ok&&ok(r)}catch(e){no&&no(e)}},10)}}});return p}
window.confirm=()=>true;window.alert=m=>TOASTS.push('ALERT '+m);
window.SBCALLS=0;function mcSbOk(){return !window.NOSB}function mcPubGet(k){SBCALLS++;var list=Object.values(DB).map(o=>({id:o.id,v:o.v,bom:o.bom,score:o.score,grade:o.grade,verdict:o.verdict,ans:o.ans,date:o.date,who:o.who,by:'day',at:o.at}));var recs={};Object.values(DB).forEach(o=>{recs[o.id]=JSON.parse(JSON.stringify(o))});return Promise.resolve({vev:{k:'vev',v:{top:'2026-12-09 09:00:99',list:list,recs:recs,vend:window.VEND||{}}}})}
(function(){
${cli}
window.T={VEV,vevOpen,vevCalc,vevXlsx,vevDraft,vevVendorDraft};
VEV.tpl=TPL;Object.values(DB).forEach(function(x){var c=vevCalc(x);x.score=Math.round(c.score*10)/10;x.grade=c.grade;x.verdict=c.verdict;x.ans=c.ans+'/'+c.total;});
})();
T.vevOpen();
</script></body></html>`;
fs.writeFileSync(S+'t683/page686.html',html);


(async()=>{
 const br=await chromium.launch(); const ctx=await br.newContext({viewport:{width:1900,height:1000},acceptDownloads:true}); const p=await ctx.newPage();
 const errs=[]; p.on('pageerror',e=>errs.push(e.message));
 await p.goto('file://'+S+'t683/page686.html'); await p.waitForTimeout(600);
 console.log('calls after open', await p.evaluate(()=>JSON.stringify({gsr:CALLS,sb:SBCALLS})));
 await p.click('tbody:has(.vevvn:text("에이트")) [data-vevopen] >> nth=0'); await p.waitForTimeout(200);
 console.log('calls after rec open', await p.evaluate(()=>JSON.stringify(CALLS)));
 await p.screenshot({path:S+'t683/9wide.png'});
 const w=await p.$$eval('.vevt thead th',t=>t.map(x=>Math.round(x.getBoundingClientRect().width))); console.log('col widths',w.join(','));
 await p.click('.vevsib [data-vevvop]'); await p.waitForTimeout(300);
 await p.click('#vev-vdraft'); await p.waitForTimeout(100);
 console.log('VDRAFT\n'+await p.$eval('#vev-vop',e=>e.value));
 await p.screenshot({path:S+'t683/10vend.png',fullPage:true});
 await p.click('#vev-vsave'); await p.waitForTimeout(200); console.log('vsave', await p.evaluate(()=>JSON.stringify(window.VEND&&Object.keys(VEND))), await p.evaluate(()=>TOASTS.slice(-1)));
 const [dl]=await Promise.all([p.waitForEvent('download'),p.click('[data-vevvxl]')]); await dl.saveAs(S+'t683/vendor2.xlsx');
 await p.click('[data-vevsib] >> nth=1'); await p.waitForTimeout(200); console.log('open from vend', await p.evaluate(()=>T.VEV.cur.bom));
 await p.click('#vev-back'); await p.waitForTimeout(200); console.log('back ->', await p.evaluate(()=>T.VEV.vk+' cur='+!!T.VEV.cur));
 await p.click('#vev-back'); await p.waitForTimeout(200); console.log('back2 ->', await p.evaluate(()=>T.VEV.vk), await p.$$eval('.vevvhas',t=>t.length));
 console.log('final calls', await p.evaluate(()=>JSON.stringify(CALLS)));
 console.log('errors',errs);
 await br.close();
})();
