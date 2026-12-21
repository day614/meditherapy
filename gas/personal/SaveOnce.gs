/**
 * f503(저장 실패 0 · 2026-11-16): 화면 서버 길 저장을 요청 번호(rq)로 한 번만.
 *  화면 gsr() 는 쓰기를 apiOnce(rq, 함수 이름, {a: 인자, u: undefined 였던 자리}) 로 보낸다. 연결 끊김 · 시간 초과 · 서버 오류로 응답을 못 받으면
 *  같은 rq 로 다시 보내는데 —
 *   · 처음 것이 끝났으면(결과를 스크립트 캐시에 30분) 다시 하지 않고 그 결과
 *   · 처음 것이 아직 도는 중이면 20초까지 기다렸다 결과, 그래도 도는 중이면 { __once: 'running' }(화면이 조금 뒤 다시 묻는다)
 *   · 처음 것이 오류로 끝났으면 표시를 지워 둬 다시 하면 새로 한다(사람이 다시 누른 것과 같다)
 *  부를 수 있는 함수는 google.script.run 으로 바로 부를 수 있는 것(api…)과 같다 — 권한이 넓어지지 않는다.
 *  회사 · 개인용 공통(Supabase 안 씀).
 */
// RB_ONCE_RUN_MAX: 2026-11-23 400초 → 20분. 6분 한도로 강제로 끝난 실행은 catch 가 안 돌아 's:run' 이 남는다 — 400초면 화면 다시 보내기(최대 10분) 중에
// 함수를 처음부터 다시 돌려 반쯤 들어간 쓰기가 한 번 더 들어갔다. 이제 화면은 'running' 만 받다가 끝내 실패로 알리고, 사람이 확인 후 다시 누른다(새 rq).
var RB_ONCE_TTL = 1800, RB_ONCE_CH = 30000, RB_ONCE_RUN_MAX = 1200000;
function rbOnceG_() { return (function () { return this; })() || globalThis; }
function rbOnceGet_(C, k) { var v = C.get(k); if (!v) return null; try { return JSON.parse(v); } catch (e) { return null; } }
function rbOnceStore_(C, k, v) {
  var s;
  try { s = v === undefined ? '' : JSON.stringify(v); } catch (e) { s = null; }
  if (s === null) { C.put(k, JSON.stringify({ s: 'done', nores: 1 }), RB_ONCE_TTL); return; }
  var n = Math.ceil(s.length / RB_ONCE_CH), put = {};
  if (n > 40) { C.put(k, JSON.stringify({ s: 'done', nores: 1 }), RB_ONCE_TTL); return; }
  for (var i = 0; i < n; i++) put[k + ':' + i] = s.slice(i * RB_ONCE_CH, (i + 1) * RB_ONCE_CH);
  put[k] = JSON.stringify({ s: 'done', n: n, u: v === undefined ? 1 : 0 });
  C.putAll(put, RB_ONCE_TTL);
}
function rbOnceLoad_(C, k, st) {
  if (st.nores) return { __once: 'nores' };
  if (st.u) return null;
  var keys = []; for (var i = 0; i < (st.n || 0); i++) keys.push(k + ':' + i);
  var got = keys.length ? C.getAll(keys) : {}, s = '';
  for (var j = 0; j < keys.length; j++) { if (got[keys[j]] == null) return { __once: 'nores' }; s += got[keys[j]]; }
  try { return s ? JSON.parse(s) : null; } catch (e) { return { __once: 'nores' }; }
}
function apiOnce(rq, fn, pack) {
  rq = String(rq == null ? '' : rq); fn = String(fn == null ? '' : fn);
  if (!/^[A-Za-z0-9_.:-]{8,80}$/.test(rq)) throw new Error('요청 번호가 이상합니다.');
  if (!/^api[A-Za-z0-9_]*[A-Za-z0-9]$/.test(fn) || fn === 'apiOnce' || fn === 'apiBatch') throw new Error('apiOnce: 부를 수 없는 함수 ' + fn);
  var f = rbOnceG_()[fn];
  if (typeof f !== 'function') throw new Error('Script function not found: ' + fn);
  var args = pack && Array.isArray(pack.a) ? pack.a.slice() : [];
  ((pack && pack.u) || []).forEach(function (i) { if (i >= 0 && i < args.length) args[i] = undefined; });
  var C = CacheService.getScriptCache(), k = 'once:' + rq, t0 = Date.now(), st = null;
  var L = null; try { L = LockService.getUserLock(); if (!L.tryLock(5000)) L = null; } catch (eL) { L = null; }      // 같은 사람의 같은 요청이 동시에 두 번 시작하지 않게(아주 짧게 — 표시만 보고 놓는다)
  try {
    st = rbOnceGet_(C, k);
    if (!st || (st.s === 'run' && Date.now() - st.at >= RB_ONCE_RUN_MAX)) { C.put(k, JSON.stringify({ s: 'run', at: Date.now() }), RB_ONCE_TTL); st = null; }
  } finally { if (L) try { L.releaseLock(); } catch (eR) { /* 넘어간다 */ } }
  if (st) {
    while (st && st.s === 'run' && Date.now() - t0 < 20000) { Utilities.sleep(1000); st = rbOnceGet_(C, k); }
    if (st && st.s === 'done') return rbOnceLoad_(C, k, st);
    if (st && st.s === 'run') return { __once: 'running' };
    return apiOnce(rq, fn, pack);      // 처음 것이 오류로 끝나 표시가 지워졌다 — 새로 한다
  }
  var v;
  try { v = f.apply(null, args); }
  catch (e) { try { C.remove(k); } catch (eX) { /* 넘어간다 */ } throw e; }
  try { rbOnceStore_(C, k, v); } catch (eS) { try { C.put(k, JSON.stringify({ s: 'done', nores: 1 }), RB_ONCE_TTL); } catch (eX2) { /* 넘어간다 */ } }      // 결과를 못 남겨도 '끝남'은 남긴다(다시 하면 두 번 들어감)
  return v;
}
