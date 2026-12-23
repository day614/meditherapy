/**
 * f843(담당자 "전체화면 업체명 통일화 — BOM · 발주 · 소싱 · 재고 · 업체평가, 과거 건까지"): 업체명 통일
 * vendScan_ = 읽기만 — Supabase 의 업체 이름이 들어갈 만한 글자 칸(vendor · mk · maker · loc · place · supplier · 업체 …)마다 이름별 건수
 */
function vendScan_() {
  var cols = sbSql_("select table_name, column_name from information_schema.columns where table_schema = 'public' and data_type in ('text','character varying') " +
    "and (column_name ~* '(vendor|vend|maker|^mk$|supplier|place|^loc$|company|partner|업체|제조사|매입처|보관처)')  order by 1, 2") || [];
  var out = { cols: cols, vals: {} };
  cols.forEach(function (c) {
    try {
      var q = 'select "' + c.column_name + '" as v, count(*)::int as n from public."' + c.table_name + '" where coalesce("' + c.column_name + '", \'\') <> \'\' group by 1 order by 2 desc limit 400';
      out.vals[c.table_name + '.' + c.column_name] = (sbSql_(q) || []).map(function (r) { return r.v + '\t' + r.n; });
    } catch (e) { out.vals[c.table_name + '.' + c.column_name] = ['오류 ' + e.message]; }
  });
  return out;
}
