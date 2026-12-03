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
    var T = window.__T, out = {}, w = function (ms) { return new Promise(r => setTimeout(r, ms)); };
    T.ev('SB_TOK={tabs:["lk"],exp:Date.now()+3600000}; window.__tr=0; sbTabRows=function(t){window.__tr++; return new Promise(function(r){setTimeout(function(){r([["M0136AA3","포장물 사양서","https://ex.com/spec1"],["M0136AA2","디자인","https://ex.com/old"]])},200)})}');
    T.ev('localStorage.removeItem("rb.bvLinks"); BV_LKM={}; BV_LINKC={}');
    var d = '{code:"M0136AA3",name:"블러크림",rows:[{row:10,code:"M0136AA3",type:"제품",start:"1차",end:""}],log:[],links:[],compBom:{},_sb:1}';
    document.getElementById("bomv").hidden = false;
    T.ev('bomSet(' + d + ')'); out.first = document.getElementById("bomv-links").innerText;
    await w(400); out.afterFresh = document.getElementById("bomv-links").innerText; out.mem = localStorage.getItem("rb.bvLinks");
    // 새 화면처럼: 메모리 캐시 비우고 기억(localStorage)만
    T.ev('BV_LINKC={}; BV.code=""; BV_LKAT={}; BV_LKM=JSON.parse(localStorage.getItem("rb.bvLinks"))');
    T.ev('bomSet(' + d + ')'); out.reopenImmediate = document.getElementById("bomv-links").innerText;
    await w(400); out.tabReads = window.__tr;
    // 서버가 빈 링크를 주면(지움) 기억으로 되살리지 않음
    T.ev('BV.code=""; bomSet({code:"M0136AA3",name:"블러크림",rows:[{row:10,code:"M0136AA3",type:"제품"}],log:[],links:[],compBom:{}})'); out.serverEmpty = document.getElementById("bomv-links").innerText;
    return out;
  });
  console.log(JSON.stringify(res, null, 1)); console.log('ERR', errs.length, errs.slice(0, 3));
  await b.close();
})();
