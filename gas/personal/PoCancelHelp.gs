/** f491p: 품의 취소 뒷정리(회사판 PdDirect.js 와 같은 규칙 · 개인용은 이 둘만) */
function poCancelProg_(ids) {
  if (!ids || !ids.length) return '';
  try {
    var M = metaFast_('po'), slots = dateSlots_(M.steps, M.cfg, 'po');
    bulkEditProgress_(ids, 'po', function (st) {
      var ch = false;
      ['submitted', 'approved'].forEach(function (f) { if (st.dates[f]) { delete st.dates[f]; ch = true; } if (checkByDate_(st.checks, slots, f, false).length) ch = true; });
      if (st.dates.__docAuto) { delete st.dates.__docAuto; ch = true; }
      return ch ? undefined : false;
    });
    return '';
  } catch (eP) { return '진행 기록(상신일 · 체크)은 못 지움: ' + eP.message; }
}
function poCancelDocq_(ids) {
  var q = docQueueRead_(), qch = false;
  (ids || []).forEach(function (w) { if (q['id:' + w.id]) { delete q['id:' + w.id]; qch = true; } if (w.doc && q[norm_(w.doc)]) { delete q[norm_(w.doc)]; qch = true; } });
  if (qch) docQueueWrite_(q);
}
