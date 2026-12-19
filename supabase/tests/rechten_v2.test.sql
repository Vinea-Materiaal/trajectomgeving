-- Datamodel v2: rechten per functie, registraties, clusterstand met bevestiging,
-- afronden, module E en de modulestatus. Alles in één transactie, wordt teruggedraaid.
-- Alle namen zijn verzonnen.

begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(86);

-- ---------------------------------------------------------------------
-- Testgegevens
-- ---------------------------------------------------------------------
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-000000000001', 'sanne@voorbeeld.test',   '{"naam":"Sanne de Vries"}'),
  ('00000000-0000-0000-0000-000000000002', 'daan@voorbeeld.test',    '{"naam":"Daan Smit"}'),
  ('00000000-0000-0000-0000-000000000003', 'joris@voorbeeld.test',   '{"naam":"Joris Bakker"}'),
  ('00000000-0000-0000-0000-000000000004', 'emma@voorbeeld.test',    '{"naam":"Emma Visser"}'),
  ('00000000-0000-0000-0000-000000000005', 'laurens@voorbeeld.test', '{"naam":"Laurens Mol"}'),
  ('00000000-0000-0000-0000-000000000006', 'merel@voorbeeld.test',   '{"naam":"Merel Kok"}'),
  ('00000000-0000-0000-0000-000000000011', 'bram@voorbeeld.test',    '{"naam":"Bram Koster"}'),
  ('00000000-0000-0000-0000-000000000012', 'sem@voorbeeld.test',     '{"naam":"Sem Verbeek"}'),
  ('00000000-0000-0000-0000-000000000013', 'fenna@voorbeeld.test',   '{"naam":"Fenna Vos"}');

-- Functies; kaderlid en TiO krijgen daardoor automatisch hun traject
insert into public.rollen values
  ('00000000-0000-0000-0000-000000000001', 'kaderlid'),
  ('00000000-0000-0000-0000-000000000002', 'kaderlid'),
  ('00000000-0000-0000-0000-000000000003', 'hi'),
  ('00000000-0000-0000-0000-000000000004', 'hi'),
  ('00000000-0000-0000-0000-000000000005', 'opleider'),
  ('00000000-0000-0000-0000-000000000006', 'beheerder'),
  ('00000000-0000-0000-0000-000000000011', 'kaderlid'),
  ('00000000-0000-0000-0000-000000000011', 'tio'),
  ('00000000-0000-0000-0000-000000000012', 'trainer');

-- Activiteiten: een lopende zomerweek, en in het verleden een week en een weekend die overlappen
insert into public.activiteiten (id, seizoen, soort, naam, start, eind) values
  ('a0000000-0000-0000-0000-000000000001', 2027, 'zomerweek',        'Zomerweek test', current_date - 6,  current_date),
  ('a0000000-0000-0000-0000-000000000002', 2027, 'zomerweek',        'Oude week',      current_date - 21, current_date - 15),
  ('a0000000-0000-0000-0000-000000000003', 2027, 'trainingsweekend', 'Testweekend',    current_date - 20, current_date - 18);

create temp table dn as
select case p.naam when 'Sanne de Vries' then 'sanne' when 'Daan Smit' then 'daan' when 'Bram Koster' then 'bram'
                   when 'Joris Bakker' then 'joris' else 'emma' end
       || case d.traject_id when 'trainer' then '_t' when 'hi' then '_hi' else '' end as wie, d.id
from public.deelnames d join public.profielen p on p.id = d.profiel_id;
create temp table cl as
select m.traject_id, m.code, c.volgorde, c.id from public.clusters c join public.modules m on m.id = c.module_id;
create temp table mo as select traject_id, code, id from public.modules;
grant select on dn, cl, mo to authenticated, anon;

create function pg_temp.als(p uuid) returns void language sql as $$
  select set_config('request.jwt.claim.sub', p::text, true);
  select set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.d(w text) returns uuid language sql as $$ select id from dn where wie = w $$;
create function pg_temp.c(t text, k text, n int) returns uuid language sql as $$ select id from cl where traject_id = t and code = k and volgorde = n $$;
create function pg_temp.m(t text, k text) returns uuid language sql as $$ select id from mo where traject_id = t and code = k $$;

select is((select count(*) from dn)::int, 6, 'Kaderlid, TiO en HI krijgen automatisch hun traject');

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
select is((select count(*) from public.profielen where id = '00000000-0000-0000-0000-000000000002')::int, 0, 'Kaderlid ziet een ander kaderlid niet');
select is((select count(*) from public.profielen where id = '00000000-0000-0000-0000-000000000003')::int, 1, 'Kaderlid ziet de naam van een HI');
select throws_ok($$ insert into public.rollen values ('00000000-0000-0000-0000-000000000001', 'opleider') $$, '42501', null,
                 'Kaderlid kan zichzelf geen functie geven');

select lives_ok($$ insert into public.registraties (deelname_id, soort, label, tekst)
                   values (pg_temp.d('sanne'), 'gesprek', 'begin', 'Startgesprek: ik wil deze week de briefing op de steiger zelf doen.') $$,
                'Kaderlid legt zelf een gesprek vast');
select is((select a.naam from public.registraties r join public.activiteiten a on a.id = r.activiteit_id where r.label = 'begin'),
          'Zomerweek test', 'Het activiteitenlabel volgt automatisch uit de datum');
select lives_ok($$ insert into public.registraties (deelname_id, datum, tekst)
                   values (pg_temp.d('sanne'), current_date - 16, 'Achteraf: in de oude week al geoefend met de vaarbeslissing.') $$,
                'Een registratie kan achteraf, met een eerdere datum');
select is((select a.naam from public.registraties r join public.activiteiten a on a.id = r.activiteit_id where r.datum = current_date - 16),
          'Oude week', 'Achteraf krijgt de registratie het label van die datum');
select ok((select later from public.tijdlijn(pg_temp.d('sanne')) where datum = current_date - 16), 'Achteraf toegevoegd krijgt het label "later toegevoegd"');
select lives_ok($$ insert into public.registraties (deelname_id, datum, tekst) values (pg_temp.d('sanne'), current_date - 19, 'Overlap.') $$,
                'Op een datum met twee activiteiten kan het ook');
select ok((select activiteit_id is null from public.registraties where datum = current_date - 19), 'Bij overlap geen automatisch label (de app vraagt welke)');
select lives_ok($$ update public.registraties set activiteit_id = 'a0000000-0000-0000-0000-000000000003' where datum = current_date - 19 $$,
                'Bij overlap kies je zelf de activiteit');
select throws_ok($$ update public.registraties set activiteit_id = 'a0000000-0000-0000-0000-000000000001' where datum = current_date - 19 $$, 'P0001', null,
                 'Een activiteit buiten de datum kan niet');
select throws_ok($$ insert into public.registraties (deelname_id, soort, label, tekst) values (pg_temp.d('sanne'), 'opmerking', 'eind', 'x') $$,
                 '23514', null, 'Een label hoort alleen bij een gesprek');
select throws_ok($$ insert into public.registraties (deelname_id, datum, tekst) values (pg_temp.d('sanne'), current_date + 5, 'Toekomst') $$,
                 'P0001', null, 'Een registratie ligt niet in de toekomst');
select throws_ok($$ insert into public.registraties (deelname_id, tekst) values (pg_temp.d('daan'), 'Niet van mij') $$,
                 '42501', null, 'Kaderlid schrijft niet bij een ander');
update public.registraties set tekst = 'Startgesprek: briefing op de steiger zelf doen, plus de rondes.' where label = 'begin';
select ok((select bewerkt_op is not null from public.registraties where label = 'begin'), 'Een correctie krijgt het label "bewerkt"');
update public.registraties set datum = current_date - 16 where label = 'begin';
select is((select activiteit_id from public.registraties where label = 'begin'), 'a0000000-0000-0000-0000-000000000002'::uuid,
          'Een andere datum geeft een ander activiteitenlabel');
delete from public.registraties where datum = current_date - 19;
select is((select count(*) from public.registraties where datum = current_date - 19)::int, 0, 'Je haalt je eigen registratie weg');

select lives_ok($$ select public.zet_stand(pg_temp.d('sanne'), array[pg_temp.c('kader', 'A', 1)], 'beheerst') $$,
                'Kaderlid zet zelf een cluster op "beheerst" (zonder opmerking)');
select ok((select bevestigd_op is null from public.clusterstand where cluster_id = pg_temp.c('kader', 'A', 1)), 'Door het kaderlid gezet: nog niet bevestigd');
select ok((select niet_bevestigd from public.tijdlijn(pg_temp.d('sanne')) where soort = 'voortgang' limit 1), 'Op de tijdlijn staat "niet bevestigd"');
select throws_ok($$ select public.bevestig_stand(pg_temp.d('sanne'), array[pg_temp.c('kader', 'A', 1)], 'Zelf') $$, 'P0001', null,
                 'Kaderlid bevestigt de eigen stand niet');
select throws_ok($$ select public.sluit_module_af(pg_temp.d('sanne'), pg_temp.m('kader', 'A')) $$, 'P0001', null, 'Kaderlid rondt zelf niet af');
select throws_ok($$ select public.zet_stand(pg_temp.d('sanne'), array[pg_temp.c('kader', 'E', 1)], 'mee_bezig') $$, 'P0001', null,
                 'Module E werkt met stappen, niet met clusters');
select ok((select not ('go_aanvragen' = any(acties)) from public.module_status(pg_temp.d('sanne')) where code = 'C'),
          'Zolang niet alles beheerst is, staat er geen knop go-gesprek');
select throws_ok($$ insert into public.go_aanvragen (deelname_id, module_id) values (pg_temp.d('sanne'), pg_temp.m('kader', 'C')) $$,
                 'P0001', null, 'Een go-gesprek kan pas als alle clusters beheerst zijn');
select lives_ok($$ select public.zet_stand(pg_temp.d('sanne'), array(select id from cl where traject_id = 'kader' and code = 'C'), 'beheerst') $$,
                'Kaderlid zet zelf alle clusters van C op "beheerst"');
select throws_ok($$ insert into public.go_aanvragen (deelname_id, module_id) values (pg_temp.d('sanne'), pg_temp.m('kader', 'C')) $$,
                 'P0001', null, 'Zelf op "beheerst" gezet is niet genoeg: het moet bevestigd zijn');
select pg_temp.als('00000000-0000-0000-0000-000000000003');
select lives_ok($$ select public.bevestig_stand(pg_temp.d('sanne'), array(select id from cl where traject_id = 'kader' and code = 'C'), 'Gesprekken goed gevoerd.') $$,
                'HI bevestigt alle clusters van C');
select pg_temp.als('00000000-0000-0000-0000-000000000001');
select ok((select 'go_aanvragen' = any(acties) from public.module_status(pg_temp.d('sanne')) where code = 'C'), 'Nu staat de knop go-gesprek er');
select lives_ok($$ insert into public.go_aanvragen (deelname_id, module_id) values (pg_temp.d('sanne'), pg_temp.m('kader', 'C')) $$,
                'Kaderlid vraagt een go-gesprek aan');
select ok((select 'go_gevraagd' = any(acties) from public.module_status(pg_temp.d('sanne')) where code = 'C'), 'De modulestatus toont het go-gesprek');
select throws_ok($$ select public.geef_b4_vrij(pg_temp.d('sanne')) $$, 'P0001', null, 'Kaderlid geeft module E niet vrij');
select is((select count(*) from public.audit_log)::int, 0, 'Kaderlid ziet de audit-log niet');

-- ---------------------------------------------------------------------
-- HI Joris: ziet alle kaderleden, niet de TiO's
-- ---------------------------------------------------------------------
select pg_temp.als('00000000-0000-0000-0000-000000000003');
select is((select count(*) from public.deelnames where traject_id = 'kader')::int, 3, 'HI ziet alle kaderleden, zonder week of koppeling');
select is((select count(*) from public.deelnames where traject_id = 'trainer')::int, 0, 'HI ziet het traject van een TiO niet');
select is((select count(*) from public.registraties where deelname_id = pg_temp.d('sanne'))::int, 2, 'HI ziet de hele tijdlijn van een kaderlid');
select lives_ok($$ insert into public.registraties (deelname_id, soort, label, tekst)
                   values (pg_temp.d('daan'), 'gesprek', 'tussen', 'Daan vroeg om feedback op zijn rol als schipper.') $$,
                'HI legt een gesprek vast, ook als het kaderlid nog niets heeft ingevuld');
select throws_ok($$ select public.bevestig_stand(pg_temp.d('sanne'), array[pg_temp.c('kader', 'A', 1)]) $$, 'P0001', null,
                 'Bevestigen van "beheerst" kan niet zonder opmerking');
select lives_ok($$ select public.bevestig_stand(pg_temp.d('sanne'), array[pg_temp.c('kader', 'A', 1)], 'Hele week zelf de vaarbeslissing genomen.') $$,
                'HI bevestigt met een opmerking waarom');
select is((select bevestigd_door from public.clusterstand where cluster_id = pg_temp.c('kader', 'A', 1)), '00000000-0000-0000-0000-000000000003'::uuid,
          'Bij de bevestiging staat wie het deed');
select throws_ok($$ select public.zet_stand(pg_temp.d('daan'), array[pg_temp.c('kader', 'B', 1)], 'beheerst') $$, 'P0001', null,
                 'HI zet "beheerst" niet zonder opmerking');
select lives_ok($$ select public.zet_stand(pg_temp.d('daan'), array[pg_temp.c('kader', 'B', 1), pg_temp.c('kader', 'B', 2)], 'beheerst', 'Sterk eindgesprek.') $$,
                'HI zet twee clusters tegelijk op "beheerst", met één opmerking, ook als het kaderlid nog niets invulde');
select is((select count(*) from public.clusterstand where deelname_id = pg_temp.d('daan') and bevestigd_op is not null)::int, 2,
          'Door een HI gezet is meteen bevestigd');
select lives_ok($$ select public.zet_stand(pg_temp.d('daan'), array[pg_temp.c('kader', 'B', 3)], 'mee_bezig') $$, 'Bij "mee bezig" is een opmerking niet nodig');
select throws_ok($$ select public.zet_stand(pg_temp.d('daan'), array[pg_temp.c('kader', 'B', 1)], 'mee_bezig') $$, 'P0001', null,
                 'Terugzetten vanaf "beheerst" vraagt ook een opmerking');
select lives_ok($$ select public.zet_stand(pg_temp.d('daan'), array[pg_temp.c('kader', 'B', 1)], 'mee_bezig', 'Toch nog niet zelfstandig.') $$,
                'Een "beheerst" is terug te draaien');
select lives_ok($$ select public.sluit_module_af(pg_temp.d('daan'), pg_temp.m('kader', 'A'), 'Organisatiefase ZC goed gedaan.') $$,
                'HI rondt module A af');
select ok((select status = 'afgerond' and procent = 100 and 'intrekken' = any(acties) and not ('afronden' = any(acties))
           from public.module_status(pg_temp.d('daan')) where code = 'A'),
          'Afgerond: status, 100% en de juiste knoppen komen overeen');
select throws_ok($$ select public.sluit_module_af(pg_temp.d('daan'), pg_temp.m('kader', 'A')) $$, 'P0001', null, 'Twee keer afronden kan niet');
select throws_ok($$ select public.sluit_module_af(pg_temp.d('daan'), pg_temp.m('kader', 'C')) $$, 'P0001', null, 'HI geeft geen go op module C');
select lives_ok($$ select public.trek_mijlpaal_in((select mijlpaal_id from public.module_status(pg_temp.d('daan')) where code = 'A')) $$,
                'HI trekt de eigen afronding weer in');
select ok((select status <> 'afgerond' from public.module_status(pg_temp.d('daan')) where code = 'A'), 'Na intrekken is de module niet meer afgerond');
select ok((select bool_or(wie = 'Joris Bakker · HI') from public.tijdlijn(pg_temp.d('daan'))), 'Op de tijdlijn staan naam en functie');
select is((select laatst_door from public.deelname_info(pg_temp.d('daan'))), 'Joris Bakker', '"Laatst begeleid door" volgt uit de tijdlijn');
select throws_ok($$ select * from public.begeleidingsoverzicht() $$, 'P0001', null, 'Het begeleidingsoverzicht is alleen voor opleiders');

select pg_temp.als('00000000-0000-0000-0000-000000000004');
select is((select count(*) from public.deelnames where id = pg_temp.d('sanne'))::int, 1, 'Ook een andere HI ziet elk kaderlid');

-- Sanne wijzigt een bevestigde stand: dan is hij weer niet bevestigd
select pg_temp.als('00000000-0000-0000-0000-000000000001');
select lives_ok($$ select public.zet_stand(pg_temp.d('sanne'), array[pg_temp.c('kader', 'A', 1)], 'mee_bezig') $$, 'Kaderlid bewerkt de eigen stand');
select ok((select bevestigd_op is null from public.clusterstand where cluster_id = pg_temp.c('kader', 'A', 1)), 'Na een wijziging door het kaderlid is hij weer niet bevestigd');

-- ---------------------------------------------------------------------
-- Trainer Sem en TiO Bram
-- ---------------------------------------------------------------------
select pg_temp.als('00000000-0000-0000-0000-000000000012');
select is((select count(*) from public.deelnames where traject_id = 'trainer')::int, 1, 'Trainer ziet alle TiO''s');
select is((select count(*) from public.deelnames where traject_id = 'kader')::int, 0, 'Trainer ziet geen kadertrajecten');
select lives_ok($$ select public.zet_stand(pg_temp.d('bram_t'), array[pg_temp.c('trainer', 'A', 1)], 'beheerst', 'Trimkeuzes goed onderbouwd.') $$,
                'Trainer zet de stand in het traject van een TiO');
select throws_ok($$ select public.sluit_module_af(pg_temp.d('bram_t'), pg_temp.m('trainer', 'B')) $$, 'P0001', null, 'Akkoord op B geeft alleen een opleider');

select pg_temp.als('00000000-0000-0000-0000-000000000011');
select is((select count(*) from public.deelnames)::int, 2, 'Bram (kaderlid en TiO) ziet zijn eigen twee trajecten');

-- ---------------------------------------------------------------------
-- Opleider Laurens
-- ---------------------------------------------------------------------
select pg_temp.als('00000000-0000-0000-0000-000000000005');
select is((select count(*) from public.deelnames)::int, 6, 'Opleider ziet alle trajecten');
select lives_ok($$ select public.sluit_module_af(pg_temp.d('sanne'), pg_temp.m('kader', 'C'), 'Go voor PvB 4.4.') $$, 'Opleider geeft de go op C');
select is((select status::text from public.go_aanvragen where deelname_id = pg_temp.d('sanne')), 'afgehandeld', 'De go handelt de go-aanvraag af');
select ok((select status = 'pvb_open' and procent = 100 from public.module_status(pg_temp.d('sanne')) where code = 'C'),
          'Met een go staat de module op 100%, met de PvB nog open');
select lives_ok($$ select public.sluit_module_af(pg_temp.d('daan'), pg_temp.m('kader', 'D'), 'Direct.') $$,
                'Een opleider kan de go ook direct geven, zonder aanvraag');
select ok((select bool_or(tekst like 'Go op module D: Kampmanagement 4 kan worden afgenomen%') from public.tijdlijn(pg_temp.d('daan'))), 'Op de tijdlijn: go op D voor PvB KS4');
select throws_ok($$ select public.teken_b4_stap(pg_temp.d('sanne'), 1) $$, 'P0001', null, 'Geen stap in module E zonder vrijgave');
select lives_ok($$ select public.geef_b4_vrij(pg_temp.d('sanne')) $$, 'Opleider geeft module E vrij');
select throws_ok($$ select public.teken_b4_stap(pg_temp.d('sanne'), 2) $$, 'P0001', null, 'De stappen gaan in vaste volgorde');
select lives_ok($$ select public.teken_b4_stap(pg_temp.d('sanne'), 1) $$, 'Opleider tekent stap 1 af');
select throws_ok($$ select public.trek_b4_vrijgave_in(pg_temp.d('sanne')) $$, 'P0001', null, 'Vrijgave intrekken kan pas als er geen stappen meer zijn');
select lives_ok($$ select public.trek_b4_stap_in(pg_temp.d('sanne')); select public.trek_b4_vrijgave_in(pg_temp.d('sanne')) $$,
                'Stap en vrijgave zijn terug te draaien');
select lives_ok($$ insert into public.rollen values ('00000000-0000-0000-0000-000000000013', 'kaderlid') $$, 'Opleider geeft iemand de functie kaderlid');
select is((select count(*) from public.deelnames where profiel_id = '00000000-0000-0000-0000-000000000013')::int, 1, 'Daarmee staat het kadertraject klaar');
select throws_ok($$ insert into public.rollen values ('00000000-0000-0000-0000-000000000013', 'opleider') $$, '42501', null,
                 'De functie opleider geeft alleen een beheerder');
select ok((select bool_or(auteur = 'Joris Bakker' and persoon = 'Daan Smit') from public.begeleidingsoverzicht()), 'Opleider ziet in het overzicht wat Joris bij Daan deed');
select ok((select bool_and(soort in ('gesprek', 'opmerking')) from public.tijdlijn(pg_temp.d('sanne'), 'registratie')), 'De tijdlijn filtert op soort');
select ok(not exists (select 1 from public.module_status()
                      where (status = 'afgerond' and (procent <> 100 or acties && array['afronden', 'go_geven', 'akkoord', 'go_aanvragen']))
                         or (status = 'pvb_open' and (procent <> 100 or acties && array['afronden', 'go_geven', 'go_aanvragen']))
                         or (status not in ('afgerond', 'pvb_open') and acties && array['intrekken', 'uitslag', 'uitslag_terug'])),
          'Overal komen status, percentage en knoppen met elkaar overeen');

-- ---------------------------------------------------------------------
-- Beheerder Merel
-- ---------------------------------------------------------------------
select pg_temp.als('00000000-0000-0000-0000-000000000006');
select ok((select count(*) from public.audit_log) > 0, 'Beheerder ziet de audit-log');

select * from finish();
rollback;
