const fs=require('fs'); const P=fs.readFileSync(process.argv[2],'utf8');
const fn=P.slice(P.indexOf('  function basSavePre('),P.indexOf('  $("bas-form").addEventListener("submit", basSave);'));
function run(pre,patch){
  let sent=null; const lines0=[{lineId:'a',kind:'선금',date:'2026-12-04',amt:840000,payYm:'26-12'},{lineId:'b',kind:'예정',date:'2027-01-15',qty:10000,amt:1960000,payYm:'27-02'}];
  const ctx={LN_CACHE:{r1:{lines:JSON.parse(JSON.stringify(lines0))}},lnLoad(){},lnNum:x=>Number(x)||0,lnUnit:r=>r.price*2,resolveYmd:()=>null,todayIso:()=>'2026-12-02',pad2:n=>('0'+n).slice(-2),
   lnYmAdd:(iso)=>iso.slice(2,7),confirm:()=>true,alert:m=>console.log('ALERT',m),touched(){},lnBase:()=>[],rowPayFromLines(){},LN:{},renderBoard(){},renderRun(){},currentId:'',
   $:()=>({hidden:true,textContent:''}),optQ:(k,f)=>f(()=>{}),busy(){},toast:m=>console.log('TOAST',m),lnApplyResult(){},optFail(){},statusRef:()=>({}),
   gsr:()=>{const o={withSuccessHandler(f){o.s=f;return o},withFailureHandler(){return o},apiSaveLines(r,ref,send){sent=send;o.s({lines:send});}};return o;}};
  const f=new Function(...Object.keys(ctx), fn+'; return basSavePre;')(...Object.values(ctx));
  const ok=f({id:'r1',qty:10000,price:1.4,statusRow:5},pre,patch);
  return {ok,sent:sent&&sent.map(L=>L.kind+' '+L.amt+' '+L.payYm)};
}
console.log(JSON.stringify(run({keep:1,balAmt:2000000},{})));
console.log(JSON.stringify(run({rate:'30',at:'2026-12-04',balYm:'27-04'},{})));
console.log(JSON.stringify(run({rate:'30',at:'2026-12-04'},{})));
