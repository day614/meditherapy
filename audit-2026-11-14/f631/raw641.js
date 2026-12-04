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
  const res = await p.evaluate(() => new Promise(function (resolve) {
    var T = window.__T;
    try {
    T.ev('mode="po"');
    T.ev('DATA.steps=[{id:"s1",title:"발주 준비",items:[{t:"BOM 확인"},{t:"품의 상신",d:"submitted"}]},{id:"s2",title:"발주서 발송",items:[{t:"발주서 발송"},{t:"포장물사양서 이관",o:1,f:[{k:"mm",t:"mm.yyyy"}]},{t:"데이터 파일 이관",o:1,chg:1,f:[{k:"f18",t:"18층"},{k:"mm",t:"mm.yyyy"},{k:"rnl",t:"RNL"}]}]}]');
    T.ev('DATA.rows=[{id:"o1",code:"M0169AA1",name:"부스터 세럼",batch:"4차",qty:13000,price:1475,vendor:"코스메카",state:"발주",orderedAt:"26/05/20",due:"26/09/18",inQty:0,remain:13000,checks:{"s2_0":1,"fl:s2_1:mm":"2026-12-01 10:00","cy:s2_2":"Y","cs:s2_2":"문구","fl:s2_2:mm":"2026-12-02 11:00","fl:s2_2:rnl":1,"sk:s2_1":0},dates:{"ct:s2_0":"2026-05-20 09:00","cw:s2_0":"day"}},{id:"o2",code:"MP0165TB3",name:"튜브",batch:"3차",qty:20000,price:100,vendor:"튜브사",state:"발주",checks:{},dates:{}}]');
    T.ev('LN_CACHE={o1:{lines:[{kind:"예정",date:"2026-12-04",qty:"13000",amt:"19175000",payYm:"27-01"}]},o2:{lines:[{kind:"입고",date:"2026-11-30",qty:"8000",amt:"800000"},{kind:"예정",date:"2026-12-20",qty:"12000"}]}}');
    T.ev('BV_ALL={M0169AA1:[{product:"M0169AA1",code:"M0169AA1",name:"부스터 세럼",type:"완제품",qty:1,start:"1차",end:""},{product:"M0169AA1",code:"MP0165TB3",name:"튜브",type:"부자재",buy:"사급",vendor:"튜브사",qty:1,start:"1차",end:""},{product:"M0169AA1",code:"MP0001CA1",name:"캡",type:"부자재",buy:"턴키",vendor:"코스메카",qty:1,start:"1차",end:""}]}');
    T.ev('gsr=function(){var h={};var o={withSuccessHandler:function(f){h.s=f;return o},withFailureHandler:function(f){h.f=f;return o},apiMatInbAll:function(){setTimeout(function(){h.s({lines:[{oid:"o1",code:"MP0001CA1",d:"2026-12-01",qty:5000,memo:"1차",by:"day@x",at:"2026-12-01T01:00:00Z"}],links:[]})},10)}};return o}');
    T.ev('poRawSheets')(T.ev('DATA.rows'), function (sh) { resolve(sh.map(function (s) { return { name: s.name, head: s.head, rows: s.rows }; })); });
    } catch (e) { resolve({ err: String(e && e.stack || e) }); }
  }));
  console.log(JSON.stringify(res, null, 0).replace(/\],\[/g, "],\n["));
  console.log('ERR', errs.slice(0, 3));
  await b.close();
})();
