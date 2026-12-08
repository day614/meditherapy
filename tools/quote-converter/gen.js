/* 견적서 생성 로직 — 브라우저·Node 공용 */
(function (root) {
  const T = 'TEMPLATE';
  const NA = '미적용\n无';
  const r3 = v => Math.round(v * 1000) / 1000;

  function split(it, rules) {
    const color = it.colorInjection ? rules.colorInjection : 0;
    const print = r3(rules.printPerColor * (Number(it.printColors) || 0));
    const tubeCoat = it.tubeCoating ? rules.coating : 0;
    const capCoat = it.capCoating ? rules.coating : 0;
    const metal = r3((rules.metallizing || 0) * (Number(it.metallizing) || 0));
    const foil = r3((rules.hotStamp || 0) * (Number(it.hotStamp) || 0));
    const base = r3((Number(it.unitPrice) || 0) - color - print - tubeCoat - capCoat - metal - foil);
    return { base, color, print, tubeCoat, capCoat, metal, foil };
  }

  function sheetName(it, i) {
    const n = (it.shortName || it.description || ('품목' + (i + 1))).replace(/[\\/?*\[\]:]/g, ' ').trim();
    return n.slice(0, 31);
  }

  function cloneSheet(wb, src, name) {
    const ws = wb.addWorksheet(name);
    const m = JSON.parse(JSON.stringify(src.model));
    m.name = name; m.id = ws.id; m.mergeCells = m.merges;
    ws.model = m;
    ws.name = name;
    return ws;
  }

  function fmt(c, f) { c.numFmt = f; }

  function fill(ws, pi, it, rules) {
    const s = split(it, rules);
    const set = (a, v) => { ws.getCell(a).value = (v === '' || v === undefined) ? null : v; };
    const dims = [it.diameter && ('D' + it.diameter + 'mm'), it.length && ('L' + it.length + 'mm')].filter(Boolean).join(' × ');
    set('C5', pi.piNo);
    if (pi.date) { const d = new Date(pi.date + 'T00:00:00Z'); if (!isNaN(d)) set('C6', d); }
    set('C7', pi.validity || '견적일로부터 30일\n自报价日起30天');
    set('C8', Number(it.qty) || null); fmt(ws.getCell('C8'), '#,##0" 개(个)"');
    set('G5', pi.supplier); set('G6', pi.bizNo); set('G7', pi.contact);
    set('G8', [pi.email, pi.tel].filter(Boolean).join('\n'));
    set('G9', pi.address);
    set('C12', it.description);
    set('C13', '튜브 + 캡 세트 / 软管+盖' + (it.modelNo ? '  (Model ' + it.modelNo + ')' : ''));
    set('C14', [it.tubeMaterial && ('튜브: ' + it.tubeMaterial), it.capMaterial && ('캡: ' + it.capMaterial)].filter(Boolean).join(' / '));
    set('C15', [it.capacity, dims].filter(Boolean).join(' / '));
    set('C16', [it.tubeColor && ('튜브 ' + it.tubeColor), it.capColor && ('캡 ' + it.capColor)].filter(Boolean).join(' / '));
    set('C17', it.printing);
    set('C18', [it.varnish && ('바니쉬 ' + it.varnish), it.remark].filter(Boolean).join('  ·  '));
    set('C19', pi.origin || '중국 / 中国');

    // 견적 내역
    set('D24', [it.diameter && it.length ? 'D' + it.diameter + '×L' + it.length : '', '튜브+캡 맨사출'].filter(Boolean).join(' ') + '\n软管+盖 素材');
    ws.getCell('F24').value = { formula: 'ROUND(' + (Number(it.unitPrice) || 0) + '-SUM(F25:F31),3)', result: s.base };
    set('G24', 'PI 일괄단가 ' + it.unitPrice + '元 − 후가공 단가\nPI总单价 − 后加工单价');
    set('D25', it.colorInjection ? (it.colorInjectionNote || '색사출') + '\n有色注塑' : (it.capSpec || NA));
    set('F25', it.colorInjection ? rules.colorInjection : null);
    set('G25', it.colorInjection ? '색사출 ' + rules.colorInjection + '元 기준' : null);
    set('D26', NA); set('F26', null); set('G26', null);
    set('D27', it.printColors ? (it.printing || '') + '\n= ' + it.printColors + '도' : NA);
    ws.getCell('F27').value = it.printColors ? { formula: rules.printPerColor + '*' + it.printColors, result: s.print } : null;
    set('G27', it.printColors ? rules.printPerColor + '元/도 × ' + it.printColors + '도' : null);
    set('D28', it.tubeCoating ? '튜브 ' + (it.varnish || '') + ' 바니쉬 코팅' : NA);
    set('F28', it.tubeCoating ? rules.coating : null);
    set('G28', it.tubeCoating ? '코팅 ' + rules.coating + '元 기준' : null);
    const nm = Number(it.metallizing) || 0, nf = Number(it.hotStamp) || 0;
    set('D29', nm ? (it.metallizingNote || '증착') + (nm > 1 ? '\n= ' + nm + '건' : '') : NA);
    ws.getCell('F29').value = nm ? { formula: rules.metallizing + '*' + nm, result: s.metal } : null;
    set('G29', nm ? '증착 ' + rules.metallizing + '元/건' + (nm > 1 ? ' × ' + nm + '건' : '') : null);
    set('D30', nf ? (it.hotStampNote || '박 가공') + (nf > 1 ? '\n= ' + nf + '건' : '') : NA);
    ws.getCell('F30').value = nf ? { formula: rules.hotStamp + '*' + nf, result: s.foil } : null;
    set('G30', nf ? '박 ' + rules.hotStamp + '元/건' + (nf > 1 ? ' × ' + nf + '건' : '') : null);
    set('D31', it.capCoating ? (it.capCoatingNote || '캡 스프레이 코팅') : NA);
    set('F31', it.capCoating ? rules.coating : null);
    set('G31', it.capCoating ? '코팅 ' + rules.coating + '元 기준' : null);
    ['F24', 'F25', 'F27', 'F28', 'F29', 'F30', 'F31', 'F32', 'D38'].forEach(a => fmt(ws.getCell(a), '0.000" 元"'));
    ws.getCell('D38').value = { formula: 'F32', result: Number(it.unitPrice) || 0 };
    ['D39', 'D40', 'D41'].forEach(a => set(a, null));

    set('C46', Number(pi.moq || it.qty) || null); fmt(ws.getCell('C46'), '#,##0" 개(个)"');
    set('G46', pi.sampleLT); set('C47', pi.productionLT);
    set('C48', pi.payment); set('G48', pi.incoterm);
    const tot = Number(pi.total) || 0;
    set('C60', [pi.piNo && tot ? 'PI ' + pi.piNo + ' 전체 합계 ¥' + tot.toLocaleString('en-US', { minimumFractionDigits: 2 }) + ' 중 본 품목분.' : '',
      it.remark ? '비고: ' + it.remark : '', pi.notes || ''].filter(Boolean).join('\n'));
    set('C64', [pi.supplier, pi.contact].filter(Boolean).join(' / '));
    const al = c => { ws.getCell(c).alignment = Object.assign({}, ws.getCell(c).alignment, { wrapText: true, vertical: 'middle' }); };
    ['G8', 'G9'].forEach(al);
    return s;
  }

  function addPic(wb, ws, img) {
    if (!img || !img.base64) return;
    ws.getCell('G12').value = null;
    const id = wb.addImage({ base64: img.base64, extension: 'png' });
    const W = 175, H = 270, r = Math.min(W / img.w, H / img.h) * 0.92;
    ws.addImage(id, { tl: { col: 6.1, row: 12.2 }, ext: { width: Math.round(img.w * r), height: Math.round(img.h * r) } });
  }

  function revive(json) {
    const m = JSON.parse(json, (k, v) => (typeof v === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(v)) ? new Date(v) : v);
    m.worksheets.forEach(w => { w.mergeCells = w.merges; });
    return m;
  }

  // entries: [{pi, item, img}]
  async function build(ExcelJS, tplJson, entries, rules) {
    const wb = new ExcelJS.Workbook();
    const fromJson = typeof tplJson === 'string';
    if (fromJson) wb.model = revive(tplJson); else await wb.xlsx.load(tplJson);
    const base = wb.getWorksheet(T);
    const used = {}, names = entries.map((e, i) => {
      let n = sheetName(e.item, i); while (used[n]) n = n.slice(0, 27) + '_' + (i + 1); used[n] = 1; return n;
    });
    const sheets = entries.map((e, i) => i === 0 ? base : cloneSheet(wb, base, names[i]));
    base.name = names[0];
    const res = entries.map((e, i) => { const s = fill(sheets[i], e.pi, e.item, rules); addPic(wb, sheets[i], e.img); return s; });
    sheets.forEach(ws => { ws.pageSetup.printArea = 'A1:H65'; ws.getRow(35).addPageBreak(); });
    wb.calcProperties.fullCalcOnLoad = true;
    return { buffer: await wb.xlsx.writeBuffer(), split: res };
  }

  root.QuoteGen = { split, build, sheetName };
  if (typeof module !== 'undefined') module.exports = root.QuoteGen;
})(typeof window !== 'undefined' ? window : globalThis);
