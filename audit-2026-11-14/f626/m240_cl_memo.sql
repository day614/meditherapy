-- m240_cl_memo (f626): 마감 탭 30번째 칸 '비고'(memo). 지금 live 정의를 읽어 고친다(다른 세션이 바꾼 부분은 그대로).
do $m$
declare d text;
begin
  select pg_get_functiondef('public.rb_close_keys()'::regprocedure) into d;
  if position('''memo''' in d) = 0 then
    if position('''updated'']' in d) = 0 then raise exception 'rb_close_keys 모양이 다름'; end if;
    d := replace(d, '''updated'']', '''updated'',''memo'']'); execute d;
  end if;
  select pg_get_functiondef('public.rb_close_do(text,text,jsonb)'::regprocedure) into d;
  if position('rb_pad(cells, 29)' in d) > 0 or position('1 .. 29' in d) > 0 then
    d := replace(replace(d, 'rb_pad(cells, 29)', 'rb_pad(cells, 30)'), '1 .. 29', '1 .. 30'); execute d;
  end if;
end $m$;
-- 사본 머리글 줄에도 30번째 '비고'
update sheet_rows set cells = (case when jsonb_array_length(cells) >= 30 then cells else rb_pad(cells, 29) end) || '["비고"]'::jsonb
 where tab = '_실행판_마감' and "row" = 1 and jsonb_array_length(cells) < 30;
update sheet_rows set cells = jsonb_set(cells, '{29}', '"비고"')
 where tab = '_실행판_마감' and "row" = 1 and jsonb_array_length(cells) >= 30 and coalesce(cells->>29, '') = '';
