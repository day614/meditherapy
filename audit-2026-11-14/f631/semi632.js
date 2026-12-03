const { chromium } = require('playwright'); const fs = require('fs');
(async () => {
  let html = fs.readFileSync(process.argv[2], 'utf8');
  const lines = html.split('\n'); const end = lines.findIndex((l, i) => l === '})();' && lines[i + 1] === '</script>');
  lines.splice(end, 0, '  window.__T = { ev: function (s) { return eval(s); } };'); html = lines.join('\n');
  const stub = `<script>window.__BUILD='x';window.google={script:{run:(function mk(h){var o={withSuccessHandler:function(f){return mk(Object.assign({},h,{s:f}))},withFailureHandler:function(f){return mk(Object.assign({},h,{f:f}))},withUserObject:function(){return mk(h)}};return new Proxy(o,{get:function(t,k){if(k in t)return t[k];return function(){window.__calls=window.__calls||{};window.__calls[k]=(window.__calls[k]||0)+1;var hh=h;setTimeout(function(){if(hh.f)hh.f(new Error('mock'))},50)}}})})({}),host:{close:function(){}}}};</script>`;
  html = html.replace(/<head[^>]*>/i, m => m + stub);
  const b = await chromium.launch(); const p = await b.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.route('**/*', r => r.request().url().startsWith('http://app.local') ? r.fulfill({ contentType: 'text/html', body: html }) : r.abort());
  await p.goto('http://app.local/', { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(2500);
  const res = await p.evaluate(async () => {
    var T = window.__T, out = {};
    T.ev('BV.code="M0136AA3"; BV.name="블러 크림"; BV.round=2; BV.semi=null; BV.newProduct=false; BV.fix=null; BV.adds=[]; BV.rows=[{row:10,code:"M0136AA3",type:"제품",vendor:"한국콜마",_s:1,_e:99},{row:11,code:"MP0136TB5",type:"튜브+캡",vendor:"중국",_s:1,_e:99}]; ITEMDB=[{code:"MX0136AA2",name:"x"},{code:"MX0136AA3",name:"블러 크림 미품",vendor:"한국콜마"},{code:"MP0136TB5"}];');
    out.cand = T.ev('bvSemiCand()');
    T.ev('ITEMDB=[{code:"MX0136AA1"},{code:"MX0136AB4"},{code:"MX0136AA2"}]'); out.cand2 = T.ev('bvSemiCand()');
    T.ev('ITEMDB=[{code:"MX0136AA3",name:"블러 크림 미품",vendor:"한국콜마"}]');
    var bv = document.getElementById('bomv-slink'); T.ev('bvSemiLinkBar()'); out.bar = bv.hidden ? 'HIDDEN' : bv.innerText;
    T.ev('bomFixOpen=function(){BV.fix={rows:[]}}; bvModeBar=function(){}; bvShowKeep=function(){ document.getElementById("bomv-rows").innerHTML = bvAddEditHtml(); }');
    document.querySelector('[data-semiadd]').click();
    await new Promise(r => setTimeout(r, 300));
    out.type = (document.getElementById('bomf-type') || {}).value; out.pick = (document.getElementById('bomf-pick') || {}).value;
    out.vendor = (document.getElementById('bomf-vendor') || {}).value; out.buy = (document.getElementById('bomf-buy') || {}).value; out.name = (document.getElementById('bomf-name') || {}).value;
    out.msg = document.getElementById('bomv-msg').textContent; out.wiz = T.ev('JSON.stringify(SEMIWIZ)');
    // ① 저장 뒤: 반제품 줄이 생겼다고 치고
    T.ev('BV.fix=null; BV.rows.push({row:12,code:"MX0136AA3",type:"반제품",vendor:"한국콜마",_s:2,_e:99}); bvSemiState=function(v){return {sc:"MX0136AA3",own:false,mats:[],linked:false,canL:true}}');
    var clicked = null; document.getElementById('bomv-rows').innerHTML = '<tr><td><button data-semipickgo="12">g</button></td></tr>';
    document.querySelector('[data-semipickgo="12"]').addEventListener('click', function (e) { clicked = 12; e.stopPropagation(); });
    T.ev('bvSemiLinkBar()'); await new Promise(r => setTimeout(r, 100));
    out.autoPick = clicked; out.wiz2 = T.ev('SEMIWIZ'); out.msg2 = document.getElementById('bomv-msg').textContent;
    return out;
  });
  console.log(JSON.stringify(res, null, 1)); console.log('ERR', errs.length, errs.slice(0, 3));
  await b.close();
})();
