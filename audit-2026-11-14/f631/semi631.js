const { chromium } = require('playwright'); const fs = require('fs');
(async () => {
  let html = fs.readFileSync(process.argv[2], 'utf8');
  const lines = html.split('\n'); const end = lines.findIndex((l, i) => l === '})();' && lines[i + 1] === '</script>');
  lines.splice(end, 0, '  window.__T = { ev: function (s) { return eval(s); } };'); html = lines.join('\n');
  const stub = `<script>window.__BUILD='x';window.google={script:{run:(function mk(h){var o={withSuccessHandler:function(f){return mk(Object.assign({},h,{s:f}))},withFailureHandler:function(f){return mk(Object.assign({},h,{f:f}))},withUserObject:function(){return mk(h)}};return new Proxy(o,{get:function(t,k){if(k in t)return t[k];return function(){window.__calls=window.__calls||{};window.__calls[k]=(window.__calls[k]||0)+1;var hh=h;setTimeout(function(){if(hh.f)hh.f(new Error('mock'))},50)}}})})({}),host:{close:function(){}}}};</script>`;
  html = html.replace(/<head[^>]*>/i, m => m + stub);
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1500, height: 500 }, deviceScaleFactor: 1 });
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.route('**/*', r => r.request().url().startsWith('http://app.local') ? r.fulfill({ contentType: 'text/html', body: html }) : r.abort());
  await p.goto('http://app.local/', { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(2500);
  const res = await p.evaluate(() => {
    var T = window.__T, out = {};
    T.ev('BV.code="M0085AA1"; BV.round=1; BV.semi=null; BV.order=null; BV.fix={rows:[]}; BV.rows=[{row:10,code:"M0085AA1",type:"제품",name:"크림",qty:1,_s:1,_e:99,start:"1",end:""},{row:11,code:"HX0085AA1",type:"반제품",name:"히디프 아우라 안티에이징 퍼밍 크림 80ml 미품",vendor:"한국콜마",buy:"턴키",qty:1,unit:5000,_s:1,_e:99,start:"1",end:""},{row:12,code:"MP0085TB1",type:"튜브",name:"튜브",vendor:"A",qty:1,_s:1,_e:99,start:"1",end:""}]; BV.mods={}; BV.adds=[];');
    T.ev('bvSemiState=function(v){return {sc:String(v.code).toUpperCase(),own:true,mats:[],newHere:false,linked:true,pend:false,canL:false}}; bvSemiPinAt=function(){return 0}; bvCompLive=function(){return {max:1}}; bvCompUnitCost=function(){return 5123}; bvCompSegs=function(){return [{p:1,t:"1차"}]}; bvSemiAlias=function(){return ""}; bvFixRows=function(){return BV.rows}');
    var bv = document.getElementById('bomv'); bv.classList.add('fixmode'); bv.style.cssText='position:fixed;inset:0;z-index:99999;background:#fff;visibility:visible;opacity:1;transform:none'; bv.style.setProperty('display','block','important'); bv.hidden=false; var tb = document.createElement('div'); tb.innerHTML = '<div id="bomv-wrap"><table class="bomt"><tbody>' + T.ev('BV.rows').slice(1).map(function (v) { return T.ev('bvFixRowHtml')(v); }).join('') + '</tbody></table></div>';
    bv.innerHTML=''; bv.appendChild(tb); document.body.appendChild(bv);
    out.semi = document.querySelector('tr.semihead').innerText.replace(/\s+/g, ' ').slice(0, 300);
    out.pick = !!document.querySelector('[data-semipick]'); out.one = !!document.querySelector('[data-slone]');
    var called = null; T.ev('bomLoad=function(c){window.__opened=c}');
    var sel = document.querySelector('[data-slone]'); sel.value = 'open'; sel.dispatchEvent(new Event('change', { bubbles: true }));
    out.opened = window.__opened; out.selAfter = sel.value;
    return out;
  });
  await (await p.$('#bomv tr.semihead')).screenshot({ path: process.argv[3] });
  console.log(JSON.stringify(res, null, 1)); console.log('ERR', errs.length, errs.slice(0, 3));
  await b.close();
})();
