const fs=require('fs');
function run(file){
const P=fs.readFileSync(file,'utf8');
const fn=P.slice(P.indexOf('  function bvNgSags() {'),P.indexOf('  function bvNgSagBar() {'));
const R=(product,type,code,vendor,buy,qty)=>({product,type,code,vendor,buy,qty,name:code,unit:1,_s:1,_e:1e9});
const act=[R('M0167AA2','제품','M0167AA2','한국콜마','턴키+사급',1),R('M0167AA2','봉합라벨','MP0000SL9','동명사','턴키',1),R('M0167AA2','아웃박스','MP0167OB1','두보산업','턴키',0.025),R('M0167AA2','단상자','MP0167CA2','성진인쇄','턴키',1),R('M0167AA2','반제품','MX0121AA2','한국콜마','턴키+사급',1),R('M0167AA2','반제품','MX0120AA2','한국콜마','턴키+사급',1)];
const compBom={MX0121AA2:[R('MX0121AA2','반제품','MX0121AA2','한국콜마','턴키+사급',1),R('MX0121AA2','튜브+캡','MP0165TB3','중국 (HERO)','사급',1)],MX0120AA2:[R('MX0120AA2','반제품','MX0120AA2','한국콜마','턴키+사급',1),R('MX0120AA2','튜브+캡','MP0136TB6','중국 (HERO)','사급',1)]};
const ctx={BV:{ngRow:0,code:'M0167AA2',round:1,compBom},NG:[{code:'M0167AA2'}],bvRowsFor:()=>act,bvPlan:()=>1,bvNum:x=>Number(x)||0,bvCur:()=>'원화'};
const f=new Function(...Object.keys(ctx), fn+'; return bvNgSags();');
return f(...Object.values(ctx)).map(x=>x.code+(x.sep?'(따로 발주)':'(사급)')+' per='+x.per);
}
console.log('고치기 전:', run(process.argv[2]).join(', '));
console.log('고친 뒤 :', run(process.argv[3]).join(', '));
