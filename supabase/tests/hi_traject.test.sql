-- Traject van een hoofdinstructeur: zelfscan op datum, waar let ik op, reflectie, reacties.
-- Alles gedeeld met de andere HI's en opleiders; kaderleden en trainers zien niets.
-- Alles in één transactie, wordt teruggedraaid. Alle namen zijn verzonnen.

begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(24);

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

create temp table dn as select d.profiel_id, d.traject_id, d.id from public.deelnames d;
create temp table mo as select code, id from public.modules where traject_id = 'hi';
grant select on dn, mo to authenticated;

create function pg_temp.als(p uuid) returns void language sql as $$
  select set_config('request.jwt.claim.sub', p::text, true);
  select set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.hi(p uuid) returns uuid language sql as $$ select id from dn where profiel_id = p and traject_id = 'hi' $$;
create function pg_temp.scan(a text, b text, fa boolean, fb boolean) returns jsonb language sql as $$
  select jsonb_build_array(
    jsonb_build_object('module', (select id from mo where code = 'A'), 'niveau', a, 'focus', fa),
    jsonb_build_object('module', (select id from mo where code = 'B'), 'niveau', b, 'focus', fb),
    jsonb_build_object('module', (select id from mo where code = 'C'), 'niveau', 'goed', 'focus', false),
    jsonb_build_object('module', (select id from mo where code = 'D'), 'niveau', 'helpen', 'focus', false))
$$;

select is((select count(*) from dn where traject_id = 'hi')::int, 2, 'Iedere HI krijgt automatisch het HI-traject');
select is((select count(*) from public.modules where traject_id = 'hi')::int, 4, 'Het HI-traject heeft vier modules');

set local role authenticated;

-- Joris vult zijn zelfscan in
select pg_temp.als('00000000-0000-0000-0000-000000000003');
select lives_ok($$ select public.bewaar_zelfscan(pg_temp.hi('00000000-0000-0000-0000-000000000003'), pg_temp.scan('nieuw', 'ontwikkeling', true, false), 'Elke ochtend kort kaderoverleg.', current_date - 60) $$,
                'HI vult de zelfscan in, met een eerste stap');
select throws_ok($$ select public.bewaar_zelfscan(pg_temp.hi('00000000-0000-0000-0000-000000000003'), pg_temp.scan('nieuw', 'nieuw', true, true) || jsonb_build_array(jsonb_build_object('module', (select id from mo where code = 'C'), 'niveau', 'nieuw', 'focus', true))) $$,
                 'P0001', null, 'Hooguit twee focusmodules');
select throws_ok($$ select public.bewaar_zelfscan(pg_temp.hi('00000000-0000-0000-0000-000000000003'), pg_temp.scan('goed', 'goed', false, false), null, current_date + 5) $$,
                 'P0001', null, 'Een zelfscan ligt niet in de toekomst');
select lives_ok($$ select public.bewaar_zelfscan(pg_temp.hi('00000000-0000-0000-0000-000000000003'), pg_temp.scan('goed', 'ontwikkeling', false, true), 'Meer ruimte laten aan de schipper.') $$,
                'Later een nieuwe zelfscan: de oude blijft bewaard');
select is((select count(*) from public.hi_scans where deelname_id = pg_temp.hi('00000000-0000-0000-0000-000000000003'))::int, 2, 'Beide scans staan er, op datum');
select is((select m.niveau::text from public.hi_scans s join public.hi_scan_modules m on m.scan_id = s.id
           where s.deelname_id = pg_temp.hi('00000000-0000-0000-0000-000000000003') and m.module_id = (select id from mo where code = 'A')
           order by s.datum desc, s.op desc limit 1), 'goed', 'De nieuwste scan is de huidige stand: A van "nieuw" naar "gaat goed"');
select lives_ok($$ insert into public.registraties (deelname_id, soort, tekst) values (pg_temp.hi('00000000-0000-0000-0000-000000000003'), 'let_op', 'Deze week let ik op: niet het werk van de schipper overnemen.') $$,
                'HI legt vast waar hij op let');
select lives_ok($$ insert into public.registraties (deelname_id, soort, tekst) values (pg_temp.hi('00000000-0000-0000-0000-000000000003'), 'reflectie', 'Ging beter dan vorige week.') $$,
                'HI legt een reflectie vast');
select throws_ok($$ insert into public.registraties (deelname_id, soort, tekst) values ((select id from dn where traject_id = 'kader'), 'reflectie', 'x') $$,
                 'P0001', null, '"Reflectie" hoort alleen bij het HI-traject');
select throws_ok($$ select public.zet_stand(pg_temp.hi('00000000-0000-0000-0000-000000000003'), array(select c.id from public.clusters c join mo on mo.id = c.module_id where mo.code = 'A' limit 1), 'mee_bezig') $$,
                 null, null, 'In het HI-traject houd je geen stand per cluster bij');
select is((select count(*) from public.module_status(pg_temp.hi('00000000-0000-0000-0000-000000000003')))::int, 0, 'Het HI-traject heeft geen modulestatus (niets af te ronden)');

-- Collega-HI Emma ziet alles en reageert
select pg_temp.als('00000000-0000-0000-0000-000000000004');
select is((select count(*) from public.deelnames where traject_id = 'hi')::int, 2, 'Een HI ziet de HI-trajecten van collega''s');
select is((select count(*) from public.hi_scans where deelname_id = pg_temp.hi('00000000-0000-0000-0000-000000000003'))::int, 2, 'Een collega ziet de zelfscans');
select is((select count(*) from public.registraties where deelname_id = pg_temp.hi('00000000-0000-0000-0000-000000000003'))::int, 2, 'Een collega ziet alles wat de HI vastlegde');
select throws_ok($$ insert into public.registraties (deelname_id, soort, tekst) values (pg_temp.hi('00000000-0000-0000-0000-000000000003'), 'let_op', 'Niet van mij.') $$,
                 'P0001', null, 'Een collega schrijft geen "Waar let ik op?" voor een ander');
select lives_ok($$ insert into public.registraties (deelname_id, soort, tekst, reactie_op)
                   values (pg_temp.hi('00000000-0000-0000-0000-000000000003'), 'opmerking', 'Herkenbaar! Bel me als je wilt sparren.',
                           (select id from public.registraties where soort = 'let_op')) $$,
                'Een collega reageert op een item');
select throws_ok($$ select public.bewaar_zelfscan(pg_temp.hi('00000000-0000-0000-0000-000000000003'), pg_temp.scan('goed', 'goed', false, false)) $$,
                 'P0001', null, 'Een collega vult de zelfscan van een ander niet in');
select throws_ok($$ select public.verwijder_zelfscan((select id from public.hi_scans limit 1)) $$, 'P0001', null, 'Een collega haalt geen zelfscan weg');

-- Kaderlid en trainer zien niets
select pg_temp.als('00000000-0000-0000-0000-000000000001');
select is((select count(*) from public.hi_scans)::int + (select count(*) from public.deelnames where traject_id = 'hi')::int, 0, 'Een kaderlid ziet niets van het HI-traject');
select pg_temp.als('00000000-0000-0000-0000-000000000012');
select is((select count(*) from public.registraties where deelname_id = pg_temp.hi('00000000-0000-0000-0000-000000000003'))::int, 0, 'Een trainer ziet niets van het HI-traject');

-- Opleider plaatst een opmerking; Joris haalt een eigen scan weg
select pg_temp.als('00000000-0000-0000-0000-000000000005');
select lives_ok($$ insert into public.registraties (deelname_id, tekst) values (pg_temp.hi('00000000-0000-0000-0000-000000000003'), 'Mooie groei op A.') $$,
                'Een opleider plaatst een opmerking');
select pg_temp.als('00000000-0000-0000-0000-000000000003');
select lives_ok($$ select public.verwijder_zelfscan((select id from public.hi_scans order by op limit 1)) $$, 'De HI haalt een eigen scan weg');

select * from finish();
rollback;
