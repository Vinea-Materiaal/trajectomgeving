-- Fase 2: traject van een trainer en het CWO V-logboek. Wie ziet wat, wie mag wat.
-- Alles in één transactie, wordt teruggedraaid. Alle namen zijn verzonnen.

begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(38);

-- Bram is TiO én kaderlid, zodat we kunnen zien dat de trajecten gescheiden blijven.
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-000000000003', 'joris@voorbeeld.test',   '{"naam":"Joris Bakker"}'),
  ('00000000-0000-0000-0000-000000000005', 'laurens@voorbeeld.test', '{"naam":"Laurens Mol"}'),
  ('00000000-0000-0000-0000-000000000011', 'bram@voorbeeld.test',    '{"naam":"Bram Koster"}'),
  ('00000000-0000-0000-0000-000000000012', 'sem@voorbeeld.test',     '{"naam":"Sem Verbeek"}'),
  ('00000000-0000-0000-0000-000000000013', 'fenna@voorbeeld.test',   '{"naam":"Fenna Vos"}');
insert into public.rollen values
  ('00000000-0000-0000-0000-000000000003', 'hi'),
  ('00000000-0000-0000-0000-000000000005', 'opleider'),
  ('00000000-0000-0000-0000-000000000011', 'tio'),
  ('00000000-0000-0000-0000-000000000011', 'kaderlid'),
  ('00000000-0000-0000-0000-000000000012', 'trainer');

insert into public.activiteiten (id, seizoen, soort, naam, start, eind, open_tot) values
  ('a0000000-0000-0000-0000-000000000001', 2027, 'zomerweek',        'Testweek open',     current_date - 2, current_date + 3, current_date + 5),
  ('a0000000-0000-0000-0000-000000000011', 2027, 'trainingsweekend', 'Testweekend open',  current_date - 1, current_date + 1, current_date + 3),
  ('a0000000-0000-0000-0000-000000000012', 2027, 'meiopleiding',     'Testmeiopleiding',  current_date - 1, current_date + 5, current_date + 7);

create temp table ids as select (select id from public.locaties where naam = 'Us Hiem') as ushiem;
grant select on ids to authenticated;

insert into public.inzet (id, activiteit_id, locatie_id, persoon_id, functie, coach_id) values
  -- kampweek: Bram als kaderlid, coach Joris
  ('10000000-0000-0000-0000-000000000011', 'a0000000-0000-0000-0000-000000000001', (select ushiem from ids), '00000000-0000-0000-0000-000000000011', 'kader', '00000000-0000-0000-0000-000000000003'),
  -- trainingsweekend: Bram als TiO, begeleider Sem (trainer)
  ('10000000-0000-0000-0000-000000000012', 'a0000000-0000-0000-0000-000000000011', (select ushiem from ids), '00000000-0000-0000-0000-000000000011', 'tio', '00000000-0000-0000-0000-000000000012');

insert into public.deelnames (id, profiel_id, traject_id) values
  ('d0000000-0000-0000-0000-000000000011', '00000000-0000-0000-0000-000000000011', 'kader'),
  ('d0000000-0000-0000-0000-000000000012', '00000000-0000-0000-0000-000000000011', 'trainer');

create temp table cl as
select m.traject_id, m.code, c.volgorde, c.id from public.clusters c join public.modules m on m.id = c.module_id;
create temp table mo as select traject_id, code, id from public.modules;
grant select on cl, mo to authenticated;

create function pg_temp.als(p uuid) returns void language sql as $$
  select set_config('request.jwt.claim.sub', p::text, true);
  select set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
$$;

select is((select count(*) from public.modules where traject_id = 'trainer')::int, 4, 'Het traject van een trainer heeft vier modules');

set local role authenticated;

-- ---------------------------------------------------------------------
-- Trajecten blijven gescheiden
-- ---------------------------------------------------------------------
select pg_temp.als('00000000-0000-0000-0000-000000000003');
select is((select count(*) from public.deelnames where traject_id = 'kader')::int, 1, 'Coach Joris ziet het kadertraject van Bram');
select is((select count(*) from public.deelnames where traject_id = 'trainer')::int, 0, 'Coach Joris ziet het trainerstraject van Bram niet');

select pg_temp.als('00000000-0000-0000-0000-000000000012');
select is((select count(*) from public.deelnames where traject_id = 'trainer')::int, 1, 'Begeleider Sem ziet het trainerstraject van Bram');
select is((select count(*) from public.deelnames where traject_id = 'kader')::int, 0, 'Begeleider Sem ziet het kadertraject van Bram niet');
select is((select count(*) from public.focus where inzet_id = '10000000-0000-0000-0000-000000000011')::int, 0, 'Begeleider Sem ziet de kampweek van Bram niet');

-- ---------------------------------------------------------------------
-- Wie begeleidt wat
-- ---------------------------------------------------------------------
select is((select count(*) from public.modules_van_coach('10000000-0000-0000-0000-000000000012'))::int, 2, 'Een trainer (I4) begeleidt twee modules');
select lives_ok($$ select public.voeg_focus_toe('10000000-0000-0000-0000-000000000012', (select id from cl where traject_id = 'trainer' and code = 'A' and volgorde = 1)) $$,
                'Trainer kiest een focus in A (eigen vaardigheid)');
select lives_ok($$ select public.voeg_focus_toe('10000000-0000-0000-0000-000000000012', (select id from cl where traject_id = 'trainer' and code = 'D' and volgorde = 1)) $$,
                'Trainer (ook examinator) kiest een focus in D');
select throws_ok($$ select public.voeg_focus_toe('10000000-0000-0000-0000-000000000012', (select id from cl where traject_id = 'trainer' and code = 'B' and volgorde = 1)) $$,
                 'P0001', null, 'Trainer begeleidt geen B');
select throws_ok($$ select public.voeg_focus_toe('10000000-0000-0000-0000-000000000012', (select id from cl where traject_id = 'kader' and code = 'A' and volgorde = 1)) $$,
                 'P0001', null, 'Een cluster van het kadertraject kan niet in een opleidingsmoment');
select is((select count(*) from public.clusterstand where deelname_id = 'd0000000-0000-0000-0000-000000000012')::int, 2,
          'De stand komt bij het trainerstraject');
select throws_ok($$ select public.sluit_module_af('d0000000-0000-0000-0000-000000000012', (select id from mo where traject_id = 'trainer' and code = 'D')) $$,
                 'P0001', null, 'Een trainer geeft geen akkoord op D');

-- Meiopleiding: HI Joris begeleidt B en C, en in de meiopleiding geen A
reset role;
insert into public.inzet (id, activiteit_id, locatie_id, persoon_id, functie, coach_id) values
  ('10000000-0000-0000-0000-000000000013', 'a0000000-0000-0000-0000-000000000012', (select id from public.locaties where naam = 'Us Hiem'),
   '00000000-0000-0000-0000-000000000011', 'tio', '00000000-0000-0000-0000-000000000003');
set local role authenticated;
select pg_temp.als('00000000-0000-0000-0000-000000000003');
select lives_ok($$ select public.voeg_focus_toe('10000000-0000-0000-0000-000000000013', (select id from cl where traject_id = 'trainer' and code = 'C' and volgorde = 1)) $$,
                'HI begeleidt C in de meiopleiding');
select is((select count(*) from public.deelnames where traject_id = 'trainer')::int, 1, 'Als begeleider ziet de HI nu het trainerstraject');
select pg_temp.als('00000000-0000-0000-0000-000000000005');
select throws_ok($$ select public.voeg_focus_toe('10000000-0000-0000-0000-000000000013', (select id from cl where traject_id = 'trainer' and code = 'A' and volgorde = 1)) $$,
                 'P0001', null, 'In de meiopleiding geen module A, ook niet via een opleider');

-- Akkoord door de opleider
select lives_ok($$ select public.sluit_module_af('d0000000-0000-0000-0000-000000000012', (select id from mo where traject_id = 'trainer' and code = 'B'), 'PvB 4.1 behaald') $$,
                'Opleider geeft akkoord op B (PvB 4.1)');
select throws_ok($$ select public.sluit_module_af('d0000000-0000-0000-0000-000000000012', (select id from mo where traject_id = 'trainer' and code = 'A')) $$,
                 'P0001', null, 'Module A gaat via het CWO V-diploma');
select ok((select bool_or(tekst like 'Akkoord PvB 4.1%') from public.tijdlijn('d0000000-0000-0000-0000-000000000012')),
          'Het akkoord staat op de tijdlijn van het trainerstraject');

-- ---------------------------------------------------------------------
-- CWO V-logboek
-- ---------------------------------------------------------------------
select pg_temp.als('00000000-0000-0000-0000-000000000013');
select throws_ok($$ select public.open_cwo5_logboek('00000000-0000-0000-0000-000000000012') $$, 'P0001', null,
                 'De verantwoordelijk opleider moet een opleider of OiO zijn');
create temp table lb as select public.open_cwo5_logboek('00000000-0000-0000-0000-000000000005') as id;
grant select on lb to authenticated;
select is((select count(*) from public.cwo5_logboeken)::int, 1, 'Fenna (geen TiO) opent haar eigen logboek');
select throws_ok($$ select public.zet_aftekenaar((select id from lb), '00000000-0000-0000-0000-000000000012', true) $$, 'P0001', null,
                 'De deelnemer houdt de lijst "mag aftekenen" niet zelf bij');
select throws_ok($$ insert into public.cwo5_dagdelen (logboek_id, datum, leervraag, trainer_id) values ((select id from lb), current_date, 'x', '00000000-0000-0000-0000-000000000005') $$,
                 '42501', null, 'Dagdelen gaan alleen via de functies');

select pg_temp.als('00000000-0000-0000-0000-000000000012');
select is((select count(*) from public.cwo5_logboeken)::int, 0, 'Een trainer die niet op de lijst staat, ziet het logboek niet');

select pg_temp.als('00000000-0000-0000-0000-000000000005');
select public.zet_aftekenaar((select id from lb), '00000000-0000-0000-0000-000000000012', true);

select pg_temp.als('00000000-0000-0000-0000-000000000012');
select is((select count(*) from public.cwo5_logboeken)::int, 1, 'Op de lijst ziet de trainer het hele logboek');
select is((select count(*) from public.profielen where id = '00000000-0000-0000-0000-000000000013')::int, 1, 'En de naam van de deelnemer');

select pg_temp.als('00000000-0000-0000-0000-000000000013');
select throws_ok($$ select public.bewaar_dagdeel((select id from lb), null, current_date, 'Paasweekend', 'Hoogaan', '00000000-0000-0000-0000-000000000003') $$,
                 'P0001', null, 'De trainer moet op de lijst staan');
create temp table dd as select public.bewaar_dagdeel((select id from lb), null, current_date, 'Paasweekend', 'Hoogaan bij 4-5 Bft', '00000000-0000-0000-0000-000000000012') as id;
grant select on dd to authenticated;
select throws_ok($$ select public.teken_dagdeel_af((select id from dd)) $$, 'P0001', null, 'De deelnemer tekent zelf niet af');

select pg_temp.als('00000000-0000-0000-0000-000000000003');
select throws_ok($$ select public.teken_dagdeel_af((select id from dd)) $$, 'P0001', null, 'Iemand anders tekent niet af');

select pg_temp.als('00000000-0000-0000-0000-000000000012');
select lives_ok($$ select public.teken_dagdeel_af((select id from dd)) $$, 'De trainer tekent het dagdeel af');

select pg_temp.als('00000000-0000-0000-0000-000000000013');
select throws_ok($$ select public.verwijder_dagdeel((select id from dd)) $$, 'P0001', null, 'Een afgetekend dagdeel blijft staan');
select lives_ok($$ select public.verwijder_dagdeel(public.bewaar_dagdeel((select id from lb), null, current_date, null, 'Foutje', '00000000-0000-0000-0000-000000000012')) $$,
                'Een niet-afgetekend dagdeel mag de deelnemer weghalen');

-- Nog elf dagdelen, alle afgetekend door de opleider; een dertiende kan niet
select public.bewaar_dagdeel((select id from lb), null, current_date, null, 'Dagdeel ' || g, '00000000-0000-0000-0000-000000000012') from generate_series(2, 12) g;
select throws_ok($$ select public.bewaar_dagdeel((select id from lb), null, current_date, null, 'Te veel', '00000000-0000-0000-0000-000000000012') $$,
                 'P0001', null, 'Deel 1 heeft twaalf dagdelen');

select pg_temp.als('00000000-0000-0000-0000-000000000005');
select throws_ok($$ select public.cwo5_stap((select id from lb), 'intern') $$, 'P0001', null, 'Akkoord intern pas na twaalf afgetekende dagdelen');
select public.teken_dagdeel_af(id) from public.cwo5_dagdelen where afgetekend_op is null;
select public.cwo5_stap((select id from lb), 'intern');
select throws_ok($$ select public.registreer_extern((select id from lb), '5-6 jun 2027', 'Alleen één trainer', 'boven_niveau') $$, 'P0001', null,
                 'Minimaal twee externe trainers');
select public.registreer_extern((select id from lb), '5-6 jun 2027', 'Externe trainer 1, Externe trainer 2', 'boven_niveau');
select throws_ok($$ select public.cwo5_stap((select id from lb), 'diploma') $$, 'P0001', null, 'Diploma pas na versturen');
select public.cwo5_stap((select id from lb), 'verstuurd');
select public.cwo5_stap((select id from lb), 'diploma');
select ok((select diploma_op is not null from public.cwo5_logboeken where id = (select id from lb)), 'Diploma geregistreerd');
select ok((select count(*) >= 15 from public.cwo5_tijdlijn((select id from lb))), 'Alle stappen staan op de tijdlijn van het logboek');

select * from finish();
rollback;
