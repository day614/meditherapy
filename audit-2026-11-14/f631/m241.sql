-- m241_hf_roundup (f634): 핸들링피 = 단가 × 환율 × % 를 원 단위 올림(ROUNDUP(…,0)) — 수식 계산기(rb_bom_eval)가 ROUNDUP(식,0) 을 알게 하고, 핸들링피 넣기(rb_bom_hfapply)가 올림 수식을 쓴다. live 정의를 읽어 고친다.
do $m$
declare d text;
begin
  select pg_get_functiondef('public.rb_bom_eval(text,jsonb,jsonb,text,jsonb)'::regprocedure) into d;
  if position('ru boolean' in d) = 0 then
    if position('out_ text := '''';' in d) = 0 or position('s := regexp_replace(coalesce(f, ''''), ''^\s*='', '''');' in d) = 0 or position('return trim_scale(round(res, 10));' in d) = 0 then raise exception 'rb_bom_eval 모양이 다름'; end if;
    d := replace(d, 'out_ text := '''';', 'out_ text := ''''; ru boolean := false;');
    d := replace(d, 's := regexp_replace(coalesce(f, ''''), ''^\s*='', '''');',
      's := regexp_replace(coalesce(f, ''''), ''^\s*='', ''''); ru := s ~* ''^\s*ROUNDUP\s*\((.*),\s*0\s*\)\s*$''; if ru then s := regexp_replace(s, ''^\s*ROUNDUP\s*\((.*),\s*0\s*\)\s*$'', ''\1'', ''i''); end if;');
    d := replace(d, 'return trim_scale(round(res, 10));', 'if ru then res := sign(res) * ceil(abs(round(res, 9)) - 0.000000001); end if; return trim_scale(round(res, 10));');
    execute d;
  end if;
  select pg_get_functiondef(p.oid) into d from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'rb_bom_hfapply';
  if position('=ROUNDUP(R[0]C[' in d) = 0 then
    if position('want := ''=R[0]C['' ||' in d) = 0 or position('trim_scale(pct)::text || ''%'';' in d) = 0 then raise exception 'rb_bom_hfapply 모양이 다름'; end if;
    d := replace(d, 'want := ''=R[0]C['' ||', 'want := ''=ROUNDUP(R[0]C['' ||');
    d := replace(d, 'trim_scale(pct)::text || ''%'';', 'trim_scale(pct)::text || ''%,0)'';');
    execute d;
  end if;
end $m$;
