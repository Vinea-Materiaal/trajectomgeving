-- Feedbackronde 4 (21 december 2026): stand vast na afronding, correcties en ongedaan maken, datum bij mijlpalen,
-- gezakt en CWO C terugdraaien, beheer (functies, activiteiten), HI-traject (reacties, laatste zelfscan).
-- Alles in één transactie, wordt teruggedraaid. Alle namen zijn verzonnen.

begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(55);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-000000000001', 'sanne@voorbeeld.test',   '{"naam":"Sanne de Vries"}'),
  ('00000000-0000-0000-0000-000000000003', 'joris@voorbeeld.test',   '{"naam":"Joris Bakker"}'),
  ('00000000-0000-0000-0000-000000000004', 'emma@voorbeeld.test',    '{"naam":"Emma Visser"}'),
  ('00000000-0000-0000-0000-000000000005', 'laurens@voorbeeld.test', '{"naam":"Laurens Mol"}'),
  ('00000000-0000-0000-0000-000000000006', 'merel@voorbeeld.test',   '{"naam":"Merel Kok"}'),
  ('00000000-0000-0000-0000-000000000011', 'bram@voorbeeld.test',    '{"naam":"Bram Koster"}'),
  ('00000000-0000-0000-0000-000000000012', 'sem@voorbeeld.test',     '{"naam":"Sem Verbeek"}');
insert into public.rollen values
  ('00000000-0000-0000-0000-000000000001', 'kaderlid'),
  ('00000000-0000-0000-0000-000000000003', 'hi'),
  ('00000000-0000-0000-0000-000000000004', 'hi'),
  ('00000000-0000-0000-0000-000000000005', 'opleider'),
  ('00000000-0000-0000-0000-000000000006', 'beheerder'),
  ('00000000-0000-0000-0000-000000000011', 'tio'),
  ('00000000-0000-0000-0000-000000000012', 'trainer');
insert into public.activiteiten (seizoen, soort, naam, start, eind) values
  (2026, 'zomerweek', 'Testweek A', current_date - 20, current_date - 14),
  (2026, 'zomerweek', 'Testweek B', current_date - 6, current_date);

-- CWO C-logboek van Bram met twaalf afgetekende dagdelen (klaar voor het akkoord intern)
insert into public.cwo5_logboeken (id, profiel_id) values ('00000000-0000-0000-0000-0000000000c5', '00000000-0000-0000-0000-000000000011');
insert into public.cwo5_dagdelen (logboek_id, datum, leervraag, trainer_id, afgetekend_door, afgetekend_op)
select '00000000-0000-0000-0000-0000000000c5', current_date - 30 + n, 'Leervraag ' || n,
       '00000000-0000-0000-0000-000000000012', '00000000-0000-0000-0000-000000000012', now()
from generate_series(1, 12) n;

create temp table dn as
select case p.naam when 'Sanne de Vries' then 'sanne' when 'Bram Koster' then 'bram' when 'Joris Bakker' then 'joris'
                   when 'Emma Visser' then 'emma' else 'x' end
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
create function pg_temp.m(t text, k text) returns uuid language sql as $$ select id from mo where traject_id = t and code = k $$;
create function pg_temp.c(k text, n int) returns uuid language sql as $$
  select id from cl where traject_id = 'kader' and code = k order by volgorde offset n - 1 limit 1 $$;
create function pg_temp.st(w text, k text) returns text language sql as $$
  select status from public.module_status(pg_temp.d(w)) where code = k $$;
create function pg_temp.ac(w text, k text) returns text[] language sql as $$
  select acties from public.module_status(pg_temp.d(w)) where code = k $$;
create function pg_temp.mp(w text, k text) returns uuid language sql as $$
  select mijlpaal_id from public.module_status(pg_temp.d(w)) where code = k $$;
create function pg_temp.a1() returns public.clusterstand language sql security definer as $$
  select * from public.clusterstand where deelname_id = (select id from dn where wie = 'sanne')
     and cluster_id = (select id from cl where traject_id = 'kader' and code = 'A' order by volgorde limit 1) $$;
create function pg_temp.nv() returns int language sql security definer as $$
  select count(*)::int from public.voortgang where deelname_id = (select id from dn where wie = 'sanne')
     and cluster_id = (select id from cl where traject_id = 'kader' and code = 'A' order by volgorde limit 1) $$;
create function pg_temp.scan(n text) returns jsonb language sql as $$
  select jsonb_agg(jsonb_build_object('module', id, 'niveau', n, 'focus', false)) from mo where traject_id = 'hi' $$;
grant execute on all functions in schema pg_temp to authenticated;

set local role authenticated;

-- ---------------------------------------------------------------------
-- Correctie binnen 10 minuten en ongedaan maken
-- ---------------------------------------------------------------------
select pg_temp.als('00000000-0000-0000-0000-000000000001');
select lives_ok($$ select public.zet_stand(pg_temp.d('sanne'), array[pg_temp.c('A', 1)], 'mee_bezig') $$, 'Kaderlid zet A1 op mee bezig');
select lives_ok($$ select public.zet_stand(pg_temp.d('sanne'), array[pg_temp.c('A', 1)], 'beheerst') $$, 'En meteen op beheerst');
select is(pg_temp.nv(), 1, 'Een correctie binnen 10 minuten overschrijft de vorige regel');
select lives_ok($$ select public.zet_stand(pg_temp.d('sanne'), array[pg_temp.c('A', 1)], 'nog_niet') $$, 'Terug naar nog niet');
select ok(pg_temp.nv() = 0 and (pg_temp.a1()).stand is null, 'Terug naar het begin: de regel en de stand zijn weg');

select pg_temp.als('00000000-0000-0000-0000-000000000003');
select lives_ok($$ select public.zet_stand(pg_temp.d('sanne'), array[pg_temp.c('A', 1)], 'beheerst', 'Programma liep strak.') $$, 'HI zet A1 op beheerst');
select pg_temp.als('00000000-0000-0000-0000-000000000001');
select lives_ok($$ select public.zet_stand(pg_temp.d('sanne'), array[pg_temp.c('A', 1)], 'mee_bezig') $$, 'Kaderlid wijzigt de bevestigde stand');
select ok((pg_temp.a1()).bevestigd_op is null, 'Daarmee vervalt de bevestiging');
select lives_ok($$ select public.zet_stand_terug(pg_temp.d('sanne'), array[pg_temp.c('A', 1)]) $$, 'Kaderlid maakt het ongedaan');
select ok((pg_temp.a1()).stand = 'beheerst' and (pg_temp.a1()).bevestigd_door = '00000000-0000-0000-0000-000000000003'
          and (pg_temp.a1()).bevestigd_toelichting = 'Programma liep strak.', 'De bevestiging van de HI staat er weer, met toelichting');
select throws_ok($$ select public.zet_stand_terug(pg_temp.d('sanne'), array[pg_temp.c('A', 1)]) $$, 'P0001', null,
                 'Ongedaan maken kan alleen met je eigen laatste wijziging');

-- ---------------------------------------------------------------------
-- Afronden met een datum; daarna ligt de stand vast
-- ---------------------------------------------------------------------
select pg_temp.als('00000000-0000-0000-0000-000000000003');
select lives_ok($$ select public.sluit_module_af(pg_temp.d('sanne'), pg_temp.m('kader', 'A'), 'Hele week zelfstandig.', current_date - 17) $$,
                'HI rondt A af met een eerdere datum');
select is((select op::date from public.mijlpalen where id = pg_temp.mp('sanne', 'A')), current_date - 17, 'De afronding staat op die datum');
select is((select activiteit from public.tijdlijn(pg_temp.d('sanne')) where soort = 'mijlpaal'), 'Testweek A',
          'En krijgt het label van de activiteit op die datum');
select is(pg_temp.st('sanne', 'A'), 'afgerond', 'A is afgerond');
select pg_temp.als('00000000-0000-0000-0000-000000000001');
select throws_ok($$ select public.zet_stand(pg_temp.d('sanne'), array[pg_temp.c('A', 2)], 'mee_bezig') $$, 'P0001', null,
                 'Na afronding ligt de stand vast voor het kaderlid');
select pg_temp.als('00000000-0000-0000-0000-000000000003');
select throws_ok($$ select public.zet_stand(pg_temp.d('sanne'), array[pg_temp.c('A', 2)], 'mee_bezig') $$, 'P0001', null,
                 'En ook voor de HI');
select throws_ok($$ select public.sluit_module_af(pg_temp.d('sanne'), pg_temp.m('kader', 'B'), 'x', current_date + 5) $$, 'P0001', null,
                 'Een datum in de toekomst kan niet');

-- ---------------------------------------------------------------------
-- Go, gezakt en gezakt terugdraaien
-- ---------------------------------------------------------------------
select lives_ok($$ select public.zet_stand(pg_temp.d('sanne'), array(select id from cl where traject_id = 'kader' and code = 'C'), 'beheerst', 'Goede gesprekken.') $$,
                'HI zet alle clusters van C op beheerst');
select is(pg_temp.st('sanne', 'C'), 'klaar', 'C is klaar voor de go');
select pg_temp.als('00000000-0000-0000-0000-000000000005');
select lives_ok($$ select public.sluit_module_af(pg_temp.d('sanne'), pg_temp.m('kader', 'C'), null, current_date - 3) $$, 'Opleider geeft de go, drie dagen terug');
select throws_ok($$ select public.geef_pvb_uitslag(pg_temp.mp('sanne', 'C'), 'gezakt', 'Te sturend.', current_date - 4) $$, 'P0001', null,
                 'De uitslag kan niet vóór de go liggen');
select lives_ok($$ select public.geef_pvb_uitslag(pg_temp.mp('sanne', 'C'), 'gezakt', 'Te sturend.', current_date - 1) $$, 'Opleider zet gezakt, gisteren');
select ok('gezakt_terug' = any(pg_temp.ac('sanne', 'C')), 'De opleider kan gezakt terugdraaien');
select lives_ok($$ select public.trek_uitslag_in((select gezakt_id from public.module_status(pg_temp.d('sanne')) where code = 'C')) $$,
                'Opleider draait gezakt terug (vergissing)');
select is(pg_temp.st('sanne', 'C'), 'pvb_open', 'De go staat weer open');

-- ---------------------------------------------------------------------
-- CWO C-logboek: alle stappen, en stap voor stap terug
-- ---------------------------------------------------------------------
select lives_ok($$ select public.cwo5_stap('00000000-0000-0000-0000-0000000000c5', 'intern', '00000000-0000-0000-0000-000000000005', current_date - 5) $$,
                'Akkoord 36 uur intern, met datum');
select lives_ok($$ select public.registreer_extern('00000000-0000-0000-0000-0000000000c5', '3-4 mei', 'Piet A, Kees B', 'boven_niveau') $$,
                'Externe training geregistreerd');
select lives_ok($$ select public.cwo5_stap('00000000-0000-0000-0000-0000000000c5', 'verstuurd') $$, 'Verstuurd');
select lives_ok($$ select public.cwo5_stap('00000000-0000-0000-0000-0000000000c5', 'diploma', null, current_date - 2) $$, 'Diploma geregistreerd');
select is(pg_temp.st('bram_t', 'A'), 'afgerond', 'Trainer A is daarmee afgerond');
select is(public.cwo5_stap_terug('00000000-0000-0000-0000-0000000000c5'), 'diploma', 'Eerst gaat het diploma terug');
select isnt(pg_temp.st('bram_t', 'A'), 'afgerond', 'En vervalt de afronding van trainer A');
select is(public.cwo5_stap_terug('00000000-0000-0000-0000-0000000000c5'), 'verstuurd', 'Dan verstuurd');
select is(public.cwo5_stap_terug('00000000-0000-0000-0000-0000000000c5'), 'extern', 'Dan de externe training');
select is(public.cwo5_stap_terug('00000000-0000-0000-0000-0000000000c5'), 'intern', 'Dan het akkoord intern');
select throws_ok($$ select public.cwo5_stap_terug('00000000-0000-0000-0000-0000000000c5') $$, 'P0001', null, 'Daarna is er niets meer terug te draaien');
select pg_temp.als('00000000-0000-0000-0000-000000000012');
select throws_ok($$ select public.cwo5_stap_terug('00000000-0000-0000-0000-0000000000c5') $$, 'P0001', null, 'Een trainer draait geen stap terug');

-- ---------------------------------------------------------------------
-- Activiteiten: labels volgen de data, alleen een beheerder haalt weg
-- ---------------------------------------------------------------------
select pg_temp.als('00000000-0000-0000-0000-000000000003');
select lives_ok($$ insert into public.registraties (deelname_id, soort, datum, tekst) values (pg_temp.d('sanne'), 'opmerking', current_date - 15, 'Sterke week.') $$,
                'HI legt achteraf iets vast in testweek A');
select pg_temp.als('00000000-0000-0000-0000-000000000005');
select is((select anders from public.activiteit_gebruik((select id from public.activiteiten where naam = 'Testweek A'), current_date - 30, current_date - 16)), 1,
          'De opleider ziet vooraf hoeveel registraties een ander label krijgen');
select lives_ok($$ update public.activiteiten set start = current_date - 30, eind = current_date - 16 where naam = 'Testweek A' $$, 'Opleider verschuift testweek A');
select is((select activiteit_id from public.registraties where tekst = 'Sterke week.'), null, 'De registratie valt erbuiten en verliest het label');
delete from public.activiteiten where naam = 'Testweek B';
select is((select count(*) from public.activiteiten)::int, 2, 'Een opleider haalt geen activiteit weg');
select pg_temp.als('00000000-0000-0000-0000-000000000006');
select lives_ok($$ delete from public.activiteiten where naam = 'Testweek A' $$, 'Een beheerder haalt een activiteit weg, ook als er iets aan hangt');
select is((select count(*) from public.activiteiten)::int, 1, 'De activiteit is weg');

-- ---------------------------------------------------------------------
-- Beheer: in één keer opslaan, eigen functie blijft
-- ---------------------------------------------------------------------
select pg_temp.als('00000000-0000-0000-0000-000000000005');
select throws_ok($$ select public.bewaar_persoon('00000000-0000-0000-0000-000000000001', 'Sanne de Vries', array['kaderlid', 'hi', 'opleider'], true) $$,
                 'P0001', null, 'Een opleider geeft geen functie opleider');
select is((select count(*) from public.rollen where profiel_id = '00000000-0000-0000-0000-000000000001')::int, 1, 'Alles of niets: ook HI is er niet bij gekomen');
select lives_ok($$ select public.bewaar_persoon('00000000-0000-0000-0000-000000000001', 'Sanne de Vries', array['kaderlid', 'hi'], true) $$,
                'Een opleider maakt een kaderlid ook HI');
select pg_temp.als('00000000-0000-0000-0000-000000000006');
select throws_ok($$ select public.bewaar_persoon('00000000-0000-0000-0000-000000000006', 'Merel Kok', array[]::text[], true) $$,
                 'P0001', null, 'Je eigen functie beheerder haal je niet weg');

-- ---------------------------------------------------------------------
-- HI-traject: reacties van anderen blijven staan; alleen de laatste zelfscan aanpassen
-- ---------------------------------------------------------------------
select pg_temp.als('00000000-0000-0000-0000-000000000003');
insert into public.registraties (id, deelname_id, soort, tekst) values ('00000000-0000-0000-0000-0000000000a1', pg_temp.d('joris_hi'), 'let_op', 'Meer loslaten.');
select pg_temp.als('00000000-0000-0000-0000-000000000004');
insert into public.registraties (deelname_id, soort, tekst, reactie_op) values (pg_temp.d('joris_hi'), 'opmerking', 'Herkenbaar!', '00000000-0000-0000-0000-0000000000a1');
select pg_temp.als('00000000-0000-0000-0000-000000000003');
select throws_ok($$ delete from public.registraties where id = '00000000-0000-0000-0000-0000000000a1' $$, 'P0001', null,
                 'Een bericht met reacties van anderen haal je niet weg');
select lives_ok($$ update public.registraties set tekst = 'Meer loslaten, minder zelf doen.' where id = '00000000-0000-0000-0000-0000000000a1' $$, 'Bewerken kan wel');
select lives_ok($$ select public.bewaar_zelfscan(pg_temp.d('joris_hi'), pg_temp.scan('nieuw'), null, current_date - 10) $$, 'Eerste zelfscan');
select lives_ok($$ select public.bewaar_zelfscan(pg_temp.d('joris_hi'), pg_temp.scan('ontwikkeling')) $$, 'Tweede zelfscan');
select throws_ok($$ select public.bewaar_zelfscan(pg_temp.d('joris_hi'), pg_temp.scan('goed'), null, current_date - 10,
                   (select id from public.hi_scans where datum = current_date - 10)) $$, 'P0001', null, 'Een eerdere scan pas je niet aan');
select lives_ok($$ select public.bewaar_zelfscan(pg_temp.d('joris_hi'), pg_temp.scan('goed'), 'Bijgesteld.', current_date,
                   (select id from public.hi_scans where datum = current_date)) $$, 'De laatste scan pas je wel aan');

select * from finish();
rollback;
