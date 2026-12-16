-- Fase 3: traject van een hoofdinstructeur. Wie ziet wat, wie mag wat. Verzonnen namen.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(18);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-000000000001', 'sanne@voorbeeld.test',   '{"naam":"Sanne de Vries"}'),
  ('00000000-0000-0000-0000-000000000003', 'joris@voorbeeld.test',   '{"naam":"Joris Bakker"}'),
  ('00000000-0000-0000-0000-000000000004', 'emma@voorbeeld.test',    '{"naam":"Emma Visser"}'),
  ('00000000-0000-0000-0000-000000000005', 'laurens@voorbeeld.test', '{"naam":"Laurens Mol"}'),
  ('00000000-0000-0000-0000-000000000012', 'sem@voorbeeld.test',     '{"naam":"Sem Verbeek"}');
insert into public.rollen values
  ('00000000-0000-0000-0000-000000000001', 'kaderlid'),
  ('00000000-0000-0000-0000-000000000003', 'hi'),
  ('00000000-0000-0000-0000-000000000004', 'hi'),
  ('00000000-0000-0000-0000-000000000005', 'opleider'),
  ('00000000-0000-0000-0000-000000000012', 'trainer');
insert into public.activiteiten (id, seizoen, soort, naam, start, eind, open_tot) values
  ('a0000000-0000-0000-0000-000000000001', 2027, 'zomerweek', 'Testweek open', current_date - 2, current_date + 3, current_date + 5);
insert into public.inzet (id, activiteit_id, locatie_id, persoon_id, functie, coach_id) values
  ('10000000-0000-0000-0000-000000000003', 'a0000000-0000-0000-0000-000000000001', (select id from public.locaties where naam = 'De Viking'),
   '00000000-0000-0000-0000-000000000003', 'hi', '00000000-0000-0000-0000-000000000005'),
  ('10000000-0000-0000-0000-000000000004', 'a0000000-0000-0000-0000-000000000001', (select id from public.locaties where naam = 'Us Hiem'),
   '00000000-0000-0000-0000-000000000004', 'hi', null);
create temp table mo as select code, id from public.modules where traject_id = 'hi';
grant select on mo to authenticated;

create function pg_temp.als(p uuid) returns void language sql as $$
  select set_config('request.jwt.claim.sub', p::text, true);
  select set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
$$;

select is((select count(*) from public.modules where traject_id = 'hi')::int, 4, 'Het HI-traject heeft vier modules');
select throws_ok($$ update public.inzet set coach_id = '00000000-0000-0000-0000-000000000012' where id = '10000000-0000-0000-0000-000000000004' $$,
                 'P0001', null, 'Een trainer kan geen begeleider van een HI zijn');

set local role authenticated;

-- Joris vult zijn traject in
select pg_temp.als('00000000-0000-0000-0000-000000000003');
select lives_ok($$ insert into public.hi_zelfscan (profiel_id, seizoen, moment, module_id, niveau, focus)
                   values (auth.uid(), 2027, 'voor', (select id from mo where code = 'C'), 'ontwikkeling', true) $$, 'HI vult de zelfscan in');
select lives_ok($$ insert into public.hi_trajecten (profiel_id, seizoen, leerpunten) values (auth.uid(), 2027, 'Meer ruimte laten aan de zeilcoach.') $$,
                'HI schrijft leerpunten');
select lives_ok($$ insert into public.hi_weken (inzet_id, let_op, reflectie, feedback, gedeeld)
                   values ('10000000-0000-0000-0000-000000000003', 'Niet zelf de indeling maken.', 'Twee keer ingegrepen.', 'Schipper: fijne dagstart.', true) $$,
                'HI vult zijn week in en deelt die');
select throws_ok($$ insert into public.hi_weken (inzet_id, reflectie) values ('10000000-0000-0000-0000-000000000004', 'x') $$,
                 '42501', null, 'Een HI schrijft niet in de week van een ander');
select throws_ok($$ insert into public.hi_zelfscan (profiel_id, seizoen, moment, module_id, niveau)
                   values ('00000000-0000-0000-0000-000000000004', 2027, 'voor', (select id from mo where code = 'A'), 'goed') $$,
                 '42501', null, 'Een HI vult niet de zelfscan van een ander in');
select throws_ok($$ insert into public.hi_notities (profiel_id, seizoen, soort, tekst) values (auth.uid(), 2027, 'zelfscan', 'x') $$,
                 '42501', null, 'Een HI schrijft geen begeleidersnotitie');

-- Emma (collega-HI)
select pg_temp.als('00000000-0000-0000-0000-000000000004');
select is((select count(*) from public.hi_zelfscan where profiel_id = '00000000-0000-0000-0000-000000000003')::int, 1, 'Collega-HI ziet de zelfscan');
select is((select count(*) from public.hi_trajecten)::int, 1, 'Collega-HI ziet de leerpunten');
select is((select count(*) from public.hi_weken)::int, 0, 'Collega-HI leest de tabel met weken (en feedback) niet');
select is((select reflectie from public.collega_hi_weken() where profiel_id = '00000000-0000-0000-0000-000000000003'), 'Twee keer ingegrepen.',
          'Collega-HI ziet de gedeelde reflectie');
select is((select count(*) from public.profielen where id = '00000000-0000-0000-0000-000000000003')::int, 1, 'HI''s kennen elkaars naam');

-- Joris zet zijn week op privé
select pg_temp.als('00000000-0000-0000-0000-000000000003');
update public.hi_weken set gedeeld = false where inzet_id = '10000000-0000-0000-0000-000000000003';
select pg_temp.als('00000000-0000-0000-0000-000000000004');
select is((select count(*) from public.collega_hi_weken() where profiel_id = '00000000-0000-0000-0000-000000000003')::int, 0, 'Een privé-week ziet een collega niet');

-- Begeleider Laurens (opleider)
select pg_temp.als('00000000-0000-0000-0000-000000000005');
select is((select feedback from public.hi_weken where inzet_id = '10000000-0000-0000-0000-000000000003'), 'Schipper: fijne dagstart.',
          'De begeleider ziet ook de privé-week en de feedback');
select lives_ok($$ insert into public.hi_notities (profiel_id, seizoen, inzet_id, soort, tekst)
                   values ('00000000-0000-0000-0000-000000000003', 2027, '10000000-0000-0000-0000-000000000003', 'week', 'Goed gesprek over loslaten.') $$,
                'Begeleider zet een notitie bij de week');

select pg_temp.als('00000000-0000-0000-0000-000000000003');
select is((select count(*) from public.hi_notities)::int, 1, 'De HI ziet de notitie van de begeleider');

-- Kaderlid
select pg_temp.als('00000000-0000-0000-0000-000000000001');
select is((select count(*) from public.hi_zelfscan)::int + (select count(*) from public.hi_trajecten)::int + (select count(*) from public.collega_hi_weken())::int, 0,
          'Een kaderlid ziet niets van het HI-traject');

select * from finish();
rollback;
