\set h '(select v->''head'' from rb_conf where k=''bomConf'')'
select 'cols', rb_bom_c('unit'), rb_bom_c('fx'), rb_bom_c('ship'), rb_bom_c('cost'), rb_bom_c('qty');
-- eval: unit 833 fx 1 × 3% = 24.99 → 25 ; 100*3% = 3 → 3 ; 1.4*200*3% = 8.4 → 9 ; plain 그대로
select 'e1', rb_bom_eval('=ROUNDUP(R[0]C[-2]*R[0]C[4]*3%,0)', jsonb_build_object(rb_bom_c('unit'), 833, rb_bom_c('fx'), 1), '{}', 'ship', :h);
select 'e2', rb_bom_eval('=ROUNDUP(R[0]C[-2]*R[0]C[4]*3%,0)', jsonb_build_object(rb_bom_c('unit'), 100, rb_bom_c('fx'), 1), '{}', 'ship', :h);
select 'e3', rb_bom_eval('=ROUNDUP(R[0]C[-2]*R[0]C[4]*3%,0)', jsonb_build_object(rb_bom_c('unit'), 1.4, rb_bom_c('fx'), 200), '{}', 'ship', :h);
select 'e4', rb_bom_eval('=R[0]C[-2]*R[0]C[4]*3%', jsonb_build_object(rb_bom_c('unit'), 833, rb_bom_c('fx'), 1), '{}', 'ship', :h);
select 'e5', rb_bom_eval('=roundup(R[0]C[-2]*3%, 0)', jsonb_build_object(rb_bom_c('unit'), 0.5), '{}', 'ship', :h);
-- hfapply: 턴키 단상자 빈 배송비 → 올림 수식 · 값
select 'h1', x->>'st', x->'w'->'f'->>'ship', x->'w'->'r'->>rb_bom_c('ship'), x->'w'->'r'->>rb_bom_c('cost')
 from (select rb_bom_hfapply(jsonb_build_object('r', jsonb_build_object('type','단상자','code','MP0136CA5','buy','턴키', rb_bom_c('unit'), 833, rb_bom_c('fx'), 1, rb_bom_c('qty'), 1, 'end_round',''), 'f', jsonb_build_object('cost','=(R[0]C[-3]*R[0]C[3]+R[0]C[-2]+R[0]C[-1])*R[0]C[-4]')), 'M0136AA3', '{"pct":3,"mode":"turnkey"}', :h) x) q;
-- 예전 올림 없는 수식은 올림 수식으로 고침
select 'h2', x->>'st', x->'w'->'f'->>'ship', x->'w'->'r'->>rb_bom_c('ship')
 from (select rb_bom_hfapply(jsonb_build_object('r', jsonb_build_object('type','단상자','code','MP0136CA5','buy','턴키', rb_bom_c('unit'), 833, rb_bom_c('fx'), 1, rb_bom_c('ship'), 24.99, rb_bom_c('qty'), 1, 'end_round',''), 'f', jsonb_build_object('ship','=R[0]C[-2]*R[0]C[4]*3%')), 'M0136AA3', '{"pct":3,"mode":"turnkey"}', :h) x) q;
-- 손 입력 값은 그대로
select 'h3', x->>'st' from (select rb_bom_hfapply(jsonb_build_object('r', jsonb_build_object('type','단상자','code','MP0136CA5','buy','턴키', rb_bom_c('unit'), 833, rb_bom_c('ship'), 50, 'end_round',''), 'f', '{}'::jsonb), 'M0136AA3', '{"pct":3,"mode":"turnkey"}', :h) x) q;
