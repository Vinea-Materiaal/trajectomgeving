-- Fase 1: zeilcoach/schipper per week, tijdlijn, go-aanvragen en B4 afronden.
-- Alles in één transactie, wordt teruggedraaid. Alle namen zijn verzonnen.

begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(24);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-000000000001', 'sanne@voorbeeld.test',   '{"naam":"Sanne de Vries"}'),
  ('00000000-0000-0000-0000-000000000002', 'daan@voorbeeld.test',    '{"naam":"Daan Smit"}'),
  ('00000000-0000-0000-0000-000000000003', 'joris@voorbeeld.test',   '{"naam":"Joris Bakker"}'),
  ('00000000-0000-0000-0000-000000000004', 'emma@voorbeeld.test',    '{"naam":"Emma Visser"}'),
  ('00000000-0000-0000-0000-000000000005', 'laurens@voorbeeld.test', '{"naam":"Laurens Mol"}');
insert into public.rollen values
  ('00000000-0000-0000-0000-000000000001', 'kaderlid'),
  ('00000000-0000-0000-0000-000000000002', 'kaderlid'),
  ('00000000-0000-0000-0000-000000000003', 'hi'),
  ('00000000-0000-0000-0000-000000000004', 'hi'),
  ('00000000-0000-0000-0000-000000000005', 'opleider');

insert into public.activiteiten (id, seizoen, soort, naam, start, eind, open_tot) values
  ('a0000000-0000-0000-0000-000000000001', 2027, 'zomerweek', 'Testweek open', current_date - 2, current_date + 3, current_date + 5),
  ('a0000000-0000-0000-0000-000000000003', 2027, 'zomerweek', 'Week 3', current_date + 20, current_date + 27, current_date + 29);

insert into public.inzet (id, activiteit_id, locatie_id, persoon_id, functie, kaderfunctie, coach_id) values
  ('10000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', (select id from public.locaties where naam = 'De Viking'),
   '00000000-0000-0000-0000-000000000001', 'kader', 'zeilcoach', '00000000-0000-0000-0000-000000000003'),
  ('10000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000001', (select id from public.locaties where naam = 'De Viking'),
   '00000000-0000-0000-0000-000000000003', 'hi', null, null);

insert into public.deelnames (id, profiel_id, traject_id) values
  ('d0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'kader'),
  ('d0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000002', 'kader');

create temp table mo as select code, id from public.modules where traject_id = 'kader';
create temp table cl as
select m.code, c.volgorde, c.id from public.clusters c join public.modules m on m.id = c.module_id where m.traject_id = 'kader';
grant select on mo, cl to authenticated;

create function pg_temp.als(p uuid) returns void language sql as $$
  select set_config('request.jwt.claim.sub', p::text, true);
  select set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
$$;

-- ---------------------------------------------------------------------
-- Zeilcoach of schipper
-- ---------------------------------------------------------------------
select throws_ok($$ insert into public.inzet (activiteit_id, locatie_id, persoon_id, functie, kaderfunctie)
                    values ('a0000000-0000-0000-0000-000000000003', (select id from public.locaties where naam = 'Us Hiem'),
                            '00000000-0000-0000-0000-000000000004', 'hi', 'schipper') $$,
                 '23514', null, 'Alleen kader heeft een functie zeilcoach of schipper');

set local role authenticated;
select pg_temp.als('00000000-0000-0000-0000-000000000005');
create temp table uitkomst as
select public.importeer_rooster(2027, '[
  {"email":"daan@voorbeeld.test",  "activiteit":"Week 3", "locatie":"Us Hiem",   "functie":"SC"},
  {"email":"sanne@voorbeeld.test", "activiteit":"Week 3", "locatie":"De Viking", "functie":"zeilcoach"},
  {"email":"emma@voorbeeld.test",  "activiteit":"Week 3", "locatie":"Us Hiem",   "functie":"HI"},
  {"email":"joris@voorbeeld.test", "activiteit":"Week 3", "locatie":"De Viking", "functie":"kok"}
]'::jsonb) as u;
select is((select (u ->> 'nieuw')::int from uitkomst), 3, 'Rooster met zc, sc en HI wordt ingeladen');
select ok((select (u -> 'niet_ingeladen' -> 0 ->> 'reden') = 'onbekende functie' from uitkomst), 'Een onbekende functie wordt teruggemeld');
select is((select kaderfunctie::text from public.inzet where persoon_id = '00000000-0000-0000-0000-000000000002'
            and activiteit_id = 'a0000000-0000-0000-0000-000000000003'), 'schipper', 'SC wordt schipper');
select is((select functie::text from public.inzet where persoon_id = '00000000-0000-0000-0000-000000000004'
            and activiteit_id = 'a0000000-0000-0000-0000-000000000003'), 'hi', 'HI wordt functie hi');

select public.importeer_rooster(2027, '[{"email":"daan@voorbeeld.test","activiteit":"Week 3","locatie":"Us Hiem","functie":"kader"}]');
select is((select kaderfunctie::text from public.inzet where persoon_id = '00000000-0000-0000-0000-000000000002'
            and activiteit_id = 'a0000000-0000-0000-0000-000000000003'), 'schipper', 'Opnieuw inladen met alleen "kader" laat schipper staan');

-- ---------------------------------------------------------------------
-- Go-gesprek aanvragen
-- ---------------------------------------------------------------------
select pg_temp.als('00000000-0000-0000-0000-000000000001');
select lives_ok($$ insert into public.go_aanvragen (deelname_id, module_id) values ('d0000000-0000-0000-0000-000000000001', (select id from mo where code = 'C')) $$,
                'Kaderlid vraagt een go-gesprek aan voor module C');
select throws_ok($$ insert into public.go_aanvragen (deelname_id, module_id) values ('d0000000-0000-0000-0000-000000000001', (select id from mo where code = 'C')) $$,
                 '23505', null, 'Per module maar één open aanvraag');
select throws_ok($$ insert into public.go_aanvragen (deelname_id, module_id) values ('d0000000-0000-0000-0000-000000000001', (select id from mo where code = 'A')) $$,
                 'P0001', null, 'Geen go-gesprek voor een module zonder go');
select throws_ok($$ insert into public.go_aanvragen (deelname_id, module_id) values ('d0000000-0000-0000-0000-000000000002', (select id from mo where code = 'D')) $$,
                 '42501', null, 'Een kaderlid vraagt niets aan voor een ander');

-- Opleider geeft de go: de aanvraag is daarmee afgehandeld
select pg_temp.als('00000000-0000-0000-0000-000000000005');
select public.sluit_module_af('d0000000-0000-0000-0000-000000000001', (select id from mo where code = 'C'), 'Sterk gesprek gevoerd.');
select is((select status::text from public.go_aanvragen where deelname_id = 'd0000000-0000-0000-0000-000000000001'), 'afgehandeld',
          'Na de go is de aanvraag afgehandeld');

-- ---------------------------------------------------------------------
-- B4 afronden
-- ---------------------------------------------------------------------
select pg_temp.als('00000000-0000-0000-0000-000000000002');
select public.meld_aan_b4();
select pg_temp.als('00000000-0000-0000-0000-000000000005');
select public.geef_b4_startgo('d0000000-0000-0000-0000-000000000002');
select public.teken_b4_stap('d0000000-0000-0000-0000-000000000002', 1);
select throws_ok($$ select public.rond_b4_af('d0000000-0000-0000-0000-000000000002') $$, 'P0001', null, 'B4 afronden kan pas na vier stappen');
select public.teken_b4_stap('d0000000-0000-0000-0000-000000000002', 2);
select public.teken_b4_stap('d0000000-0000-0000-0000-000000000002', 3);
select public.teken_b4_stap('d0000000-0000-0000-0000-000000000002', 4);
select pg_temp.als('00000000-0000-0000-0000-000000000003');
select throws_ok($$ select public.rond_b4_af('d0000000-0000-0000-0000-000000000002') $$, 'P0001', null, 'Een HI rondt B4 niet af');
select pg_temp.als('00000000-0000-0000-0000-000000000005');
select lives_ok($$ select public.rond_b4_af('d0000000-0000-0000-0000-000000000002') $$, 'Opleider rondt B4 af na vier stappen');

-- ---------------------------------------------------------------------
-- Opleider als coach: A tot en met D
-- ---------------------------------------------------------------------
reset role;
insert into public.inzet (id, activiteit_id, locatie_id, persoon_id, functie, kaderfunctie, coach_id) values
  ('10000000-0000-0000-0000-000000000009', 'a0000000-0000-0000-0000-000000000001', (select id from public.locaties where naam = 'Us Hiem'),
   '00000000-0000-0000-0000-000000000002', 'kader', 'schipper', '00000000-0000-0000-0000-000000000005');
set local role authenticated;
select pg_temp.als('00000000-0000-0000-0000-000000000002');
select lives_ok($$ select public.voeg_focus_toe('10000000-0000-0000-0000-000000000009', (select id from cl where code = 'D' and volgorde = 1)) $$,
                'Met een opleider als coach kiest het kaderlid een focus in D');
select is((select count(*) from public.modules_van_coach('10000000-0000-0000-0000-000000000009'))::int, 4,
          'Een opleider als coach begeleidt A tot en met D');
select pg_temp.als('00000000-0000-0000-0000-000000000001');
select is((select count(*) from public.modules_van_coach('10000000-0000-0000-0000-000000000001'))::int, 2,
          'Een HI zonder extra bevoegdheid begeleidt A en B');

-- ---------------------------------------------------------------------
-- Tijdlijn
-- ---------------------------------------------------------------------
select pg_temp.als('00000000-0000-0000-0000-000000000003');
insert into public.opmerkingen (deelname_id, tekst) values ('d0000000-0000-0000-0000-000000000001', 'Sterke keuze om bij windkracht 5 binnen te blijven.');
select pg_temp.als('00000000-0000-0000-0000-000000000001');
select public.voeg_focus_toe('10000000-0000-0000-0000-000000000001', (select id from cl where code = 'A' and volgorde = 1));
select public.zelfbeoordeling((select id from public.focus where inzet_id = '10000000-0000-0000-0000-000000000001'), 'beheerst', 'Ging goed.');
select pg_temp.als('00000000-0000-0000-0000-000000000003');
select public.bevestig_focus((select id from public.focus where inzet_id = '10000000-0000-0000-0000-000000000001'), 'beheerst');

select pg_temp.als('00000000-0000-0000-0000-000000000001');
select is((select count(*) from public.tijdlijn('d0000000-0000-0000-0000-000000000001') where soort = 'opmerking')::int, 1,
          'Kaderlid ziet de opmerking van de HI op de tijdlijn');
select is((select wie from public.tijdlijn('d0000000-0000-0000-0000-000000000001') where soort = 'opmerking'), 'Joris Bakker · HI',
          'Met naam en rol van de schrijver');
select ok((select bool_or(mijlpaal) from public.tijdlijn('d0000000-0000-0000-0000-000000000001') where tekst like 'Go gegeven op module C%'),
          'De go staat als mijlpaal op de tijdlijn');
select ok((select count(*) = 1 from public.tijdlijn('d0000000-0000-0000-0000-000000000001') where soort = 'week' and wie = 'Systeem'),
          'Een week met alle clusters bevestigd staat als afgesloten op de tijdlijn');
select is((select count(*) from public.tijdlijn('d0000000-0000-0000-0000-000000000002'))::int, 0,
          'Kaderlid ziet de tijdlijn van een ander niet');

select pg_temp.als('00000000-0000-0000-0000-000000000004');
select is((select count(*) from public.tijdlijn('d0000000-0000-0000-0000-000000000001'))::int, 0,
          'HI op een andere locatie ziet de tijdlijn niet');

select pg_temp.als('00000000-0000-0000-0000-000000000005');
select ok((select count(*) >= 6 from public.tijdlijn('d0000000-0000-0000-0000-000000000002') where soort in ('b4', 'mijlpaal')),
          'Opleider ziet aanmelding, start-go, stappen en afronding van B4');

select * from finish();
rollback;
