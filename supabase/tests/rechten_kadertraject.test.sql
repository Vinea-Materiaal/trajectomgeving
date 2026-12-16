-- Rechten van het kadertraject: wie ziet wat, en wie mag wat.
-- Draait met `supabase test db`. Alles gebeurt in één transactie en wordt teruggedraaid.
-- Alle namen zijn verzonnen.

begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(49);

-- ---------------------------------------------------------------------
-- Testgegevens
-- ---------------------------------------------------------------------
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-000000000001', 'sanne@voorbeeld.test',   '{"naam":"Sanne de Vries"}'),
  ('00000000-0000-0000-0000-000000000002', 'daan@voorbeeld.test',    '{"naam":"Daan Smit"}'),
  ('00000000-0000-0000-0000-000000000003', 'joris@voorbeeld.test',   '{"naam":"Joris Bakker"}'),
  ('00000000-0000-0000-0000-000000000004', 'emma@voorbeeld.test',    '{"naam":"Emma Visser"}'),
  ('00000000-0000-0000-0000-000000000005', 'laurens@voorbeeld.test', '{"naam":"Laurens Mol"}'),
  ('00000000-0000-0000-0000-000000000006', 'merel@voorbeeld.test',   '{"naam":"Merel Kok"}');

insert into public.rollen values
  ('00000000-0000-0000-0000-000000000001', 'kaderlid'),
  ('00000000-0000-0000-0000-000000000002', 'kaderlid'),
  ('00000000-0000-0000-0000-000000000003', 'hi'),
  ('00000000-0000-0000-0000-000000000004', 'hi'),
  ('00000000-0000-0000-0000-000000000005', 'opleider'),
  ('00000000-0000-0000-0000-000000000006', 'beheerder');

-- Een open week (nu) en een gesloten week (drie weken geleden)
insert into public.activiteiten (id, seizoen, soort, naam, start, eind, open_tot) values
  ('a0000000-0000-0000-0000-000000000001', 2027, 'zomerweek', 'Testweek open',
     current_date - 2, current_date + 3, current_date + 5),
  ('a0000000-0000-0000-0000-000000000002', 2027, 'zomerweek', 'Testweek dicht',
     current_date - 21, current_date - 14, current_date - 12);

create temp table ids as
select (select id from public.locaties where naam = 'De Viking') as viking,
       (select id from public.locaties where naam = 'Us Hiem')   as ushiem;
grant select on ids to authenticated, anon;

insert into public.inzet (id, activiteit_id, locatie_id, persoon_id, functie, coach_id)
select * from (values
  -- open week: Sanne op De Viking met coach Joris, Daan op Us Hiem met coach Emma
  ('10000000-0000-0000-0000-000000000001'::uuid, 'a0000000-0000-0000-0000-000000000001'::uuid, (select viking from ids), '00000000-0000-0000-0000-000000000001'::uuid, 'kader'::public.functie, '00000000-0000-0000-0000-000000000003'::uuid),
  ('10000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000001', (select viking from ids), '00000000-0000-0000-0000-000000000003', 'hi', null),
  ('10000000-0000-0000-0000-000000000003', 'a0000000-0000-0000-0000-000000000001', (select ushiem from ids), '00000000-0000-0000-0000-000000000002', 'kader', '00000000-0000-0000-0000-000000000004'),
  ('10000000-0000-0000-0000-000000000004', 'a0000000-0000-0000-0000-000000000001', (select ushiem from ids), '00000000-0000-0000-0000-000000000004', 'hi', null),
  -- gesloten week: Daan op De Viking met coach Joris
  ('10000000-0000-0000-0000-000000000005', 'a0000000-0000-0000-0000-000000000002', (select viking from ids), '00000000-0000-0000-0000-000000000002', 'kader', '00000000-0000-0000-0000-000000000003')
) v;

insert into public.deelnames (id, profiel_id, traject_id) values
  ('d0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'kader'),
  ('d0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000002', 'kader');

create temp table cl as
select m.code, c.volgorde, c.id from public.clusters c join public.modules m on m.id = c.module_id
where m.traject_id = 'kader';
grant select on cl to authenticated, anon;

create temp table mo as select code, id from public.modules where traject_id = 'kader';
grant select on mo to authenticated, anon;

-- Wisselen van gebruiker
create function pg_temp.als(p uuid) returns void language sql as $$
  select set_config('request.jwt.claim.sub', p::text, true);
  select set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
$$;

-- ---------------------------------------------------------------------
-- Niet ingelogd
-- ---------------------------------------------------------------------
set local role anon;
select throws_ok($$ select * from public.deelnames $$, '42501', null, 'Niet ingelogd: geen toegang tot trajecten');
reset role;

set local role authenticated;

-- ---------------------------------------------------------------------
-- Kaderlid Sanne
-- ---------------------------------------------------------------------
select pg_temp.als('00000000-0000-0000-0000-000000000001');
select is((select count(*) from public.deelnames)::int, 1, 'Kaderlid ziet alleen het eigen traject');
select is((select count(*) from public.profielen where id = '00000000-0000-0000-0000-000000000002')::int, 0,
          'Kaderlid ziet een kaderlid op een andere locatie niet');
select is((select count(*) from public.profielen where id = '00000000-0000-0000-0000-000000000003')::int, 1,
          'Kaderlid ziet de naam van de eigen coach');
select throws_ok($$ insert into public.rollen values ('00000000-0000-0000-0000-000000000001', 'opleider') $$,
          '42501', null, 'Kaderlid kan zichzelf geen rol geven');
select throws_ok($$ update public.profielen set actief = false where id = auth.uid() $$,
          '42501', null, 'Kaderlid kan alleen de eigen naam wijzigen');
select is((select count(*) from public.audit_log)::int, 0, 'Kaderlid ziet de audit-log niet');

-- ---------------------------------------------------------------------
-- Coach Joris (HI op De Viking)
-- ---------------------------------------------------------------------
select pg_temp.als('00000000-0000-0000-0000-000000000003');
select is((select count(*) from public.deelnames where profiel_id = '00000000-0000-0000-0000-000000000001')::int, 1,
          'Coach ziet het traject van zijn kaderlid in een open week');
select is((select count(*) from public.deelnames where profiel_id = '00000000-0000-0000-0000-000000000002')::int, 0,
          'Coach ziet een kaderlid uit een gesloten week niet meer');

select lives_ok($$ select public.voeg_focus_toe('10000000-0000-0000-0000-000000000001', (select id from cl where code = 'A' and volgorde = 1)) $$,
          'Coach kiest een focus in module A');
select throws_ok($$ select public.voeg_focus_toe('10000000-0000-0000-0000-000000000001', (select id from cl where code = 'C' and volgorde = 1)) $$,
          'P0001', null, 'Coach zonder bevoegdheid kan geen focus in module C kiezen');
select is((select stand::text from public.clusterstand where cluster_id = (select id from cl where code = 'A' and volgorde = 1)),
          'mee_bezig', 'Een focuscluster komt op "mee bezig"');

-- Opleider geeft Joris dit seizoen module C
reset role;
insert into public.hi_bevoegdheden values ('00000000-0000-0000-0000-000000000003', 2027, (select id from mo where code = 'C'));
set local role authenticated;
select pg_temp.als('00000000-0000-0000-0000-000000000003');
select lives_ok($$ select public.voeg_focus_toe('10000000-0000-0000-0000-000000000001', (select id from cl where code = 'C' and volgorde = 1)) $$,
          'Met bevoegdheid kiest de coach wel een focus in module C');

-- Sanne kiest zelf een derde focus; een vierde mag niet
select pg_temp.als('00000000-0000-0000-0000-000000000001');
select lives_ok($$ select public.voeg_focus_toe('10000000-0000-0000-0000-000000000001', (select id from cl where code = 'A' and volgorde = 2)) $$,
          'Kaderlid kiest zelf een focus');
select throws_ok($$ select public.voeg_focus_toe('10000000-0000-0000-0000-000000000001', (select id from cl where code = 'A' and volgorde = 3)) $$,
          'P0001', null, 'Maximaal drie focusclusters per week');
select throws_ok($$ select public.voeg_focus_toe('10000000-0000-0000-0000-000000000003', (select id from cl where code = 'A' and volgorde = 3)) $$,
          'P0001', null, 'Kaderlid kan geen focus kiezen in de week van een ander');

-- Zelfbeoordeling en bevestiging
select throws_ok($$ select public.bevestig_focus((select f.id from public.focus f join cl on cl.id = f.cluster_id where cl.code = 'A' and cl.volgorde = 1), 'beheerst') $$,
          'P0001', null, 'Kaderlid kan zijn eigen focus niet bevestigen');
select lives_ok($$ select public.zelfbeoordeling((select f.id from public.focus f join cl on cl.id = f.cluster_id where cl.code = 'A' and cl.volgorde = 1), 'beheerst', 'Hele week zelf de vaarbeslissing genomen.') $$,
          'Kaderlid vult de zelfbeoordeling in');

select pg_temp.als('00000000-0000-0000-0000-000000000003');
select throws_ok($$ select public.zelfbeoordeling((select f.id from public.focus f join cl on cl.id = f.cluster_id where cl.code = 'A' and cl.volgorde = 2), 'beheerst', 'x') $$,
          'P0001', null, 'Coach kan geen zelfbeoordeling invullen');
select throws_ok($$ select public.bevestig_focus((select f.id from public.focus f join cl on cl.id = f.cluster_id where cl.code = 'A' and cl.volgorde = 2), 'beheerst') $$,
          'P0001', null, 'Bevestigen kan pas na de zelfbeoordeling');

select pg_temp.als('00000000-0000-0000-0000-000000000004');
select throws_ok($$ select public.bevestig_focus((select f.id from public.focus f join cl on cl.id = f.cluster_id where cl.code = 'A' and cl.volgorde = 1), 'beheerst') $$,
          'P0001', null, 'Een HI die geen coach is kan niet bevestigen');

select pg_temp.als('00000000-0000-0000-0000-000000000003');
select lives_ok($$ select public.bevestig_focus((select f.id from public.focus f join cl on cl.id = f.cluster_id where cl.code = 'A' and cl.volgorde = 1), 'beheerst', 'Eens.') $$,
          'Coach bevestigt de zelfbeoordeling');
select is((select stand::text from public.clusterstand where cluster_id = (select id from cl where code = 'A' and volgorde = 1)),
          'beheerst', 'Na bevestiging staat het cluster op "beheerst"');
select throws_ok($$ select public.corrigeer_clusterstand('d0000000-0000-0000-0000-000000000001', (select id from cl where code = 'A' and volgorde = 1), 'nog_niet') $$,
          'P0001', null, 'Een coach kan de stand niet los corrigeren');

-- Module afronden
select lives_ok($$ select public.sluit_module_af('d0000000-0000-0000-0000-000000000001', (select id from mo where code = 'A')) $$,
          'Coach rondt module A af');
select throws_ok($$ select public.sluit_module_af('d0000000-0000-0000-0000-000000000001', (select id from mo where code = 'C')) $$,
          'P0001', null, 'Coach kan geen go op module C geven');
select throws_ok($$ select public.sluit_module_af('d0000000-0000-0000-0000-000000000002', (select id from mo where code = 'B')) $$,
          'P0001', null, 'Coach kan niets afronden voor een kaderlid uit een gesloten week');

-- ---------------------------------------------------------------------
-- Logboek
-- ---------------------------------------------------------------------
select pg_temp.als('00000000-0000-0000-0000-000000000001');
select lives_ok($$ insert into public.logboek (inzet_id, tekst) values ('10000000-0000-0000-0000-000000000001', 'Kort gesprek na de middagles.') $$,
          'Kaderlid schrijft in het eigen logboek');
select throws_ok($$ insert into public.logboek (inzet_id, tekst) values ('10000000-0000-0000-0000-000000000003', 'Niet van mij.') $$,
          '42501', null, 'Kaderlid kan niet in het logboek van een ander schrijven');
update public.logboek set tekst = 'Kort gesprek na de middagles, morgen verder.' where auteur_id = auth.uid();
select ok((select bewerkt_op is not null from public.logboek where auteur_id = auth.uid()), 'Een correctie krijgt het label "bewerkt"');
delete from public.logboek where auteur_id = auth.uid();
select is((select count(*) from public.logboek where auteur_id = auth.uid())::int, 1, 'Alleen een beheerder verwijdert');

select pg_temp.als('00000000-0000-0000-0000-000000000002');
select throws_ok($$ insert into public.logboek (inzet_id, tekst) values ('10000000-0000-0000-0000-000000000005', 'Te laat.') $$,
          '42501', null, 'In een gesloten week kan niemand behalve een opleider nog schrijven');

-- Andere HI op dezelfde locatie leest mee en plaatst opmerkingen
select pg_temp.als('00000000-0000-0000-0000-000000000004');
select is((select count(*) from public.deelnames where profiel_id = '00000000-0000-0000-0000-000000000002')::int, 1,
          'HI ziet de kaderleden op de eigen locatie');
select is((select count(*) from public.deelnames where profiel_id = '00000000-0000-0000-0000-000000000001')::int, 0,
          'HI ziet geen kaderleden op een andere locatie');

-- ---------------------------------------------------------------------
-- Go-aanvraag en B4
-- ---------------------------------------------------------------------
select pg_temp.als('00000000-0000-0000-0000-000000000001');
select lives_ok($$ insert into public.go_aanvragen (deelname_id, module_id) values ('d0000000-0000-0000-0000-000000000001', (select id from mo where code = 'C')) $$,
          'Kaderlid vraagt een go-gesprek aan');
select throws_ok($$ insert into public.go_aanvragen (deelname_id, module_id) values ('d0000000-0000-0000-0000-000000000002', (select id from mo where code = 'C')) $$,
          '42501', null, 'Kaderlid kan geen go-gesprek voor een ander aanvragen');
select lives_ok($$ select public.meld_aan_b4() $$, 'Kaderlid meldt zich aan voor B4');

select pg_temp.als('00000000-0000-0000-0000-000000000003');
select throws_ok($$ select public.geef_b4_startgo('d0000000-0000-0000-0000-000000000001') $$,
          'P0001', null, 'Een HI kan geen start-go voor B4 geven');

-- ---------------------------------------------------------------------
-- Opleider Laurens
-- ---------------------------------------------------------------------
select pg_temp.als('00000000-0000-0000-0000-000000000005');
select is((select count(*) from public.deelnames)::int, 2, 'Opleider ziet alle trajecten');
select lives_ok($$ select public.sluit_module_af('d0000000-0000-0000-0000-000000000001', (select id from mo where code = 'C')) $$,
          'Opleider geeft de go op module C');
select is((select status::text from public.go_aanvragen where deelname_id = 'd0000000-0000-0000-0000-000000000001'),
          'afgehandeld', 'De go handelt de go-aanvraag af');
select throws_ok($$ select public.teken_b4_stap('d0000000-0000-0000-0000-000000000001', 1) $$,
          'P0001', null, 'B4: geen stap zonder start-go');
select lives_ok($$ select public.geef_b4_startgo('d0000000-0000-0000-0000-000000000001') $$, 'Opleider geeft de start-go voor B4');
select throws_ok($$ select public.teken_b4_stap('d0000000-0000-0000-0000-000000000001', 2) $$,
          'P0001', null, 'B4: de stappen gaan in vaste volgorde');

-- Welke modules mag de coach deze week? (Joris heeft inmiddels C)
select pg_temp.als('00000000-0000-0000-0000-000000000001');
select is((select string_agg(m.code, ',' order by m.code) from public.bevoegde_modules('10000000-0000-0000-0000-000000000001') b join mo m on m.id = b),
          'A,B,C', 'Kaderlid ziet welke modules zijn coach deze week mag begeleiden');
select is((select count(*) from public.bevoegde_modules('10000000-0000-0000-0000-000000000003'))::int, 0,
          'Niets over de week van een ander');
select pg_temp.als('00000000-0000-0000-0000-000000000005');
select ok(not exists (select 1 from public.bevoegde_modules('10000000-0000-0000-0000-000000000001') b join mo m on m.id = b where m.code = 'E'),
          'B4 kan nooit weekfocus zijn');
select throws_ok($$ select public.voeg_focus_toe('10000000-0000-0000-0000-000000000003', (select id from cl where code = 'E' and volgorde = 1)) $$,
          'P0001', null, 'Ook een opleider zet geen B4-stap als weekfocus');

-- ---------------------------------------------------------------------
-- Beheerder Merel
-- ---------------------------------------------------------------------
select pg_temp.als('00000000-0000-0000-0000-000000000006');
select ok((select count(*) from public.audit_log) > 0, 'Beheerder ziet de audit-log');

select * from finish();
rollback;
