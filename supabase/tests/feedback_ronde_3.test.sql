-- Feedbackronde 3 (18 december 2026): go -> PvB -> uitslag, afronden in één keer (100%),
-- trainer B/D met go, module E via go, begeleidingsoverzicht met soort.
-- Alles in één transactie, wordt teruggedraaid. Alle namen zijn verzonnen.

begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(42);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-000000000001', 'sanne@voorbeeld.test',   '{"naam":"Sanne de Vries"}'),
  ('00000000-0000-0000-0000-000000000003', 'joris@voorbeeld.test',   '{"naam":"Joris Bakker"}'),
  ('00000000-0000-0000-0000-000000000005', 'laurens@voorbeeld.test', '{"naam":"Laurens Mol"}'),
  ('00000000-0000-0000-0000-000000000011', 'bram@voorbeeld.test',    '{"naam":"Bram Koster"}'),
  ('00000000-0000-0000-0000-000000000012', 'sem@voorbeeld.test',     '{"naam":"Sem Verbeek"}');
insert into public.rollen values
  ('00000000-0000-0000-0000-000000000001', 'kaderlid'),
  ('00000000-0000-0000-0000-000000000003', 'hi'),
  ('00000000-0000-0000-0000-000000000005', 'opleider'),
  ('00000000-0000-0000-0000-000000000011', 'kaderlid'),
  ('00000000-0000-0000-0000-000000000011', 'tio'),
  ('00000000-0000-0000-0000-000000000012', 'trainer');

create temp table dn as
select case p.naam when 'Sanne de Vries' then 'sanne' when 'Bram Koster' then 'bram' else 'x' end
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
create function pg_temp.st(w text, k text) returns text language sql as $$
  select status from public.module_status(pg_temp.d(w)) where code = k $$;
create function pg_temp.ac(w text, k text) returns text[] language sql as $$
  select acties from public.module_status(pg_temp.d(w)) where code = k $$;
create function pg_temp.mp(w text, k text) returns uuid language sql as $$
  select mijlpaal_id from public.module_status(pg_temp.d(w)) where code = k $$;

set local role authenticated;

-- ---------------------------------------------------------------------
-- Inhoud
-- ---------------------------------------------------------------------
select is((select pvb from public.modules where traject_id = 'kader' and code = 'D'), 'Kampmanagement 4', 'Kader D heet Kampmanagement 4');
select is((select string_agg(code, '' order by code) from public.modules where traject_id = 'trainer' and afsluiting = 'go'), 'BD',
          'Trainer B (PvB 4.1) en D (PvB 4.8) sluiten af met een go');

-- ---------------------------------------------------------------------
-- Go -> PvB open -> gezakt -> opnieuw -> geslaagd (kader C)
-- ---------------------------------------------------------------------
select pg_temp.als('00000000-0000-0000-0000-000000000003');
select lives_ok($$ select public.zet_stand(pg_temp.d('sanne'), array(select id from cl where traject_id = 'kader' and code = 'C'), 'beheerst', 'Gesprekken goed gevoerd.') $$,
                'HI zet alle clusters van C op beheerst');
select pg_temp.als('00000000-0000-0000-0000-000000000001');
select lives_ok($$ insert into public.go_aanvragen (deelname_id, module_id) values (pg_temp.d('sanne'), pg_temp.m('kader', 'C')) $$,
                'Kaderlid vraagt een go-gesprek aan');
select pg_temp.als('00000000-0000-0000-0000-000000000005');
select lives_ok($$ select public.sluit_module_af(pg_temp.d('sanne'), pg_temp.m('kader', 'C')) $$,
                'Opleider geeft de go (alles stond al op beheerst: geen reden nodig)');
select is(pg_temp.st('sanne', 'C'), 'pvb_open', 'Na de go: PvB open, nog niet afgerond');
select is((select procent from public.module_status(pg_temp.d('sanne')) where code = 'C'), 100, 'De balk staat op 100%');
select ok('uitslag' = any(pg_temp.ac('sanne', 'C')), 'De opleider krijgt de knop uitslag');

select pg_temp.als('00000000-0000-0000-0000-000000000003');
select ok(not ('uitslag' = any(pg_temp.ac('sanne', 'C'))), 'Een HI krijgt de knop uitslag niet');
select throws_ok($$ select public.geef_pvb_uitslag(pg_temp.mp('sanne', 'C'), 'geslaagd') $$, 'P0001', null, 'Een HI zet geen uitslag');

select pg_temp.als('00000000-0000-0000-0000-000000000005');
select throws_ok($$ select public.geef_pvb_uitslag(pg_temp.mp('sanne', 'C'), 'gezakt') $$, 'P0001', null, 'Gezakt kan niet zonder reden');
select lives_ok($$ select public.geef_pvb_uitslag(pg_temp.mp('sanne', 'C'), 'gezakt', 'Het reflectiegesprek bleef te sturend.') $$,
                'Opleider zet gezakt, met reden');
select is(pg_temp.st('sanne', 'C'), 'bezig', 'Na gezakt is de module weer bezig');
select ok((select bool_or(soort = 'uitslag' and tekst like 'PvB 4.4 niet gehaald: Het reflectiegesprek%') from public.tijdlijn(pg_temp.d('sanne'))),
          'Op de tijdlijn staat de reden');
select ok(not exists (select 1 from public.tijdlijn(pg_temp.d('sanne')) where soort = 'ingetrokken'),
          'Gezakt staat niet als "ingetrokken" op de tijdlijn');
select ok('go_geven' = any(pg_temp.ac('sanne', 'C')), 'De opleider kan opnieuw een go geven');

select pg_temp.als('00000000-0000-0000-0000-000000000001');
select ok('go_aanvragen' = any(pg_temp.ac('sanne', 'C')), 'Het kaderlid kan opnieuw een go-gesprek aanvragen');
select lives_ok($$ insert into public.go_aanvragen (deelname_id, module_id) values (pg_temp.d('sanne'), pg_temp.m('kader', 'C')) $$,
                'Tweede go-aanvraag lukt');

select pg_temp.als('00000000-0000-0000-0000-000000000005');
select lives_ok($$ select public.sluit_module_af(pg_temp.d('sanne'), pg_temp.m('kader', 'C')) $$, 'Tweede go');
select lives_ok($$ select public.geef_pvb_uitslag(pg_temp.mp('sanne', 'C'), 'geslaagd') $$, 'Opleider zet geslaagd');
select is(pg_temp.st('sanne', 'C'), 'afgerond', 'Geslaagd: de module is afgerond');
select ok('uitslag_terug' = any(pg_temp.ac('sanne', 'C')) and not ('intrekken' = any(pg_temp.ac('sanne', 'C'))),
          'Na geslaagd: uitslag terugdraaien, geen intrekken');
select throws_ok($$ select public.geef_pvb_uitslag(pg_temp.mp('sanne', 'C'), 'gezakt', 'x') $$, 'P0001', null, 'Een uitslag zet je één keer');
select lives_ok($$ select public.trek_uitslag_in(pg_temp.mp('sanne', 'C')) $$, 'Geslaagd terugdraaien (vergissing)');
select is(pg_temp.st('sanne', 'C'), 'pvb_open', 'Daarna staat de PvB weer open');
select lives_ok($$ select public.geef_pvb_uitslag(pg_temp.mp('sanne', 'C'), 'geslaagd') $$, 'Opnieuw geslaagd');
select is((select count(*) from public.begeleidingsoverzicht(p_persoon => '00000000-0000-0000-0000-000000000001', p_soort => 'mijlpaal')
           where soort = 'go aangevraagd')::int, 2, 'In het overzicht staan de go-aanvragen van het kaderlid zelf');
select ok((select bool_and(categorie = 'mijlpaal') from public.begeleidingsoverzicht(p_soort => 'mijlpaal')), 'Het overzicht filtert op soort');
select ok((select bool_or(soort = 'gezakt') and bool_or(soort = 'geslaagd') from public.begeleidingsoverzicht(p_soort => 'mijlpaal')),
          'In het overzicht staan gezakt en geslaagd');

-- ---------------------------------------------------------------------
-- Afronden in één keer (100%-knop)
-- ---------------------------------------------------------------------
select pg_temp.als('00000000-0000-0000-0000-000000000003');
select throws_ok($$ select public.sluit_module_af(pg_temp.d('sanne'), pg_temp.m('kader', 'A')) $$, 'P0001', null,
                 'Afronden terwijl niet alles beheerst is, kan niet zonder reden');
select lives_ok($$ select public.sluit_module_af(pg_temp.d('sanne'), pg_temp.m('kader', 'A'), 'Hele zomer zelfstandig als ZC gedraaid.') $$,
                'HI rondt A in één keer af, met reden');
select is((select count(*) from public.clusterstand cs join cl on cl.id = cs.cluster_id
           where cs.deelname_id = pg_temp.d('sanne') and cl.traject_id = 'kader' and cl.code = 'A'
             and cs.stand = 'beheerst' and cs.bevestigd_op is not null)::int,
          (select count(*) from cl where traject_id = 'kader' and code = 'A')::int, 'Alle clusters van A staan op beheerst en bevestigd');
select is((select beheerst = totaal from public.module_status(pg_temp.d('sanne')) where code = 'A'), true, 'De tellers kloppen met 100%');
select lives_ok($$ select public.trek_mijlpaal_in(pg_temp.mp('sanne', 'A')) $$, 'HI trekt de afronding in');
select is((select count(*) from public.clusterstand cs join cl on cl.id = cs.cluster_id
           where cs.deelname_id = pg_temp.d('sanne') and cl.code = 'A' and cl.traject_id = 'kader' and cs.stand = 'beheerst')::int,
          (select count(*) from cl where traject_id = 'kader' and code = 'A')::int, 'Na intrekken blijven de clusters op beheerst');

-- ---------------------------------------------------------------------
-- Trainerstraject: TiO vraagt een go aan voor B (PvB 4.1)
-- ---------------------------------------------------------------------
select pg_temp.als('00000000-0000-0000-0000-000000000012');
select lives_ok($$ select public.zet_stand(pg_temp.d('bram_t'), array(select id from cl where traject_id = 'trainer' and code = 'B'), 'beheerst', 'Trainingen goed opgebouwd.') $$,
                'Trainer zet alle clusters van B op beheerst');
select pg_temp.als('00000000-0000-0000-0000-000000000011');
select ok('go_aanvragen' = any(pg_temp.ac('bram_t', 'B')), 'De TiO kan een go-gesprek aanvragen voor PvB 4.1');
select lives_ok($$ insert into public.go_aanvragen (deelname_id, module_id) values (pg_temp.d('bram_t'), pg_temp.m('trainer', 'B')) $$,
                'TiO vraagt het go-gesprek aan');
select pg_temp.als('00000000-0000-0000-0000-000000000005');
select lives_ok($$ select public.sluit_module_af(pg_temp.d('bram_t'), pg_temp.m('trainer', 'B')) $$, 'Opleider geeft de go op trainer B');
select is(pg_temp.st('bram_t', 'B'), 'pvb_open', 'Trainer B: PvB 4.1 open');

-- ---------------------------------------------------------------------
-- Module E: na vier stappen een go, daarna de uitslag
-- ---------------------------------------------------------------------
select lives_ok($$ select public.geef_b4_vrij(pg_temp.d('sanne'));
                   select public.teken_b4_stap(pg_temp.d('sanne'), s) from generate_series(1, 4) s;
                   select public.rond_b4_af(pg_temp.d('sanne')) $$, 'Module E: vrijgave, vier stappen en de go');
select is(pg_temp.st('sanne', 'E'), 'pvb_open', 'Module E: PvB 4.7 open');

select * from finish();
rollback;
