import openpyxl, json, re
def norm(s): return re.sub(r'\s+','',str(s or ''))
def S(v): return '' if v is None else str(v).strip()
ev=openpyxl.load_workbook('in/eval.xlsx'); sv=openpyxl.load_workbook('in/survey.xlsx')
g=ev['가이드']
grades=[{'g':S(g.cell(r,2).value),'min':float(g.cell(r,3).value),'txt':S(g.cell(r,5).value)} for r in range(24,29)]
boms=[]
for name in [n for n in ev.sheetnames if n in sv.sheetnames]:
  ws=ev[name]; hr=[r for r in range(1,20) if ws.cell(r,1).value=='No'][0]
  s=sv[name]; shr=[r for r in range(1,20) if s.cell(r,1).value=='No'][0]
  SQ={}
  for r in range(shr+2,s.max_row+1):
    no=s.cell(r,1).value
    if no is not None and str(no).strip().isdigit(): SQ[int(no)]=(S(s.cell(r,3).value),S(s.cell(r,4).value))
  items=[]
  for r in range(hr+2,hr+60):
    no=ws.cell(r,1).value
    if no is None or not str(no).strip().isdigit(): continue
    n=int(no); typ=S(ws.cell(r,4).value)
    it={'no':n,'area':S(ws.cell(r,2).value).replace('\n',' '),'q':S(ws.cell(r,3).value),'t':'yn' if typ=='예/아니오' else 'sel','req':1 if S(ws.cell(r,5).value)=='필수' else 0,
        'o':[S(ws.cell(r,c).value) for c in range(6,11)],'ev':S(ws.cell(r,11).value)}
    if it['t']=='yn': it['o']=['예','','','','아니오']
    sq=SQ.get(n)
    if not sq: it['staff']=1
    elif (sq[1]=='예/아니오')!=(it['t']=='yn'): it['staff']=1; it['sq']=sq[0]      # 설문 문항이 다름 — 담당자 확인
    elif norm(sq[0])!=norm(it['q']): it['sq']=sq[0]
    items.append(it)
  assert len(items)==50, (name,len(items))
  title=S(ws['A1'].value); desc=S(ws['A2'].value)
  boms.append({'k':name,'title':title.replace('협력사 평가표 │','').strip(),'desc':desc,'items':items})
areas=[]
for b in boms:
  for it in b['items']:
    a=it['area']
    if a not in areas: areas.append(a)
tpl={'v':'2026-12-09','grades':grades,'boms':boms}
open('tpl.json','w').write(json.dumps(tpl,ensure_ascii=False,separators=(',',':')))
print(len(json.dumps(tpl,ensure_ascii=False)), grades, areas)
for b in boms: print(b['k'], [i['no'] for i in b['items'] if i.get('staff')], sum(1 for i in b['items'] if i['req']))
