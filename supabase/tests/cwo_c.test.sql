-- CWO C-logboek (voorheen CWO V): openen, dagdelen, aftekenen en terugdraaien.
-- Alles in één transactie, wordt teruggedraaid. Alle namen zijn verzonnen.

begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(33);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-000000000001', 'sanne@voorbeeld.test',   '{"naam":"Sanne de Vries"}'),
  ('00000000-0000-0000-0000-000000000003', 'joris@voorbeeld.test',   '{"naam":"Joris Bakker"}'),
  ('00000000-0000-0000-0000-000000000005', 'laurens@voorbeeld.test', '{"naam":"Laurens Mol"}'),
  ('00000000-0000-0000-0000-000000000011', 'bram@voorbeeld.test',    '{"naam":"Bram Koster"}'),
  ('00000000-0000-0000-0000-000000000012', 'sem@voorbeeld.test',     '{"naam":"Sem Verbeek"}'),
  ('00000000-0000-0000-0000-000000000014', 'noor@voorbeeld.test',    '{"naam":"Noor Jansen"}'),
  ('00000000-0000-0000-0000-000000000013', 'fenna@voorbeeld.test',   '{"naam":"Fenna Vos"}');
insert into public.rollen values
  ('00000000-0000-0000-0000-000000000001', 'kaderlid'),
  ('00000000-0000-0000-0000-000000000003', 'hi'),
  ('00000000-0000-0000-0000-000000000005', 'opleider'),
  ('00000000-0000-0000-0000-000000000011', 'tio'),
  ('00000000-0000-0000-0000-000000000012', 'trainer'),
  ('00000000-0000-0000-0000-000000000014', 'trainer');

create function pg_temp.als(p uuid) returns void language sql as $$
  select set_config('request.jwt.claim.sub', p::text, true);
  select set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.lb(p uuid) returns uuid language sql security definer as $$ select id from public.cwo5_logboeken where profiel_id = p $$;
grant execute on function pg_temp.lb(uuid) to authenticated;

set local role authenticated;

-- ---------------------------------------------------------------------
-- Openen
-- ---------------------------------------------------------------------
select pg_temp.als('00000000-0000-0000-0000-000000000013');
select lives_ok($$ select public.open_cwo5_logboek() $$, 'Fenna (geen TiO) opent zelf een logboek, zonder verantwoordelijk opleider');
select throws_ok($$ select public.open_cwo5_logboek() $$, 'P0001', null, 'Eén logboek per persoon');
select throws_ok($$ select public.open_cwo5_logboek('00000000-0000-0000-0000-000000000011') $$, 'P0001', null, 'Een zeiler opent geen logboek voor een ander');

select pg_temp.als('00000000-0000-0000-0000-000000000003');
select throws_ok($$ select public.open_cwo5_logboek('00000000-0000-0000-0000-000000000011') $$, 'P0001', null, 'Een HI opent geen logboek voor een ander');
select is((select count(*) from public.cwo5_logboeken)::int, 0, 'Een HI ziet de logboeken niet');

select pg_temp.als('00000000-0000-0000-0000-000000000012');
select lives_ok($$ select public.open_cwo5_logboek('00000000-0000-0000-0000-000000000011') $$, 'Een trainer opent het logboek voor een zeiler');
select is((select count(*) from public.cwo5_logboeken)::int, 2, 'Een trainer ziet alle logboeken');
select is((select count(*) from public.profielen where id = '00000000-0000-0000-0000-000000000013')::int, 1, 'En de namen van de zeilers');

-- ---------------------------------------------------------------------
-- Dagdelen
-- ---------------------------------------------------------------------
select pg_temp.als('00000000-0000-0000-0000-000000000013');
select is((select count(*) from public.profielen where id = '00000000-0000-0000-0000-000000000012')::int, 1, 'De zeiler ziet de namen van de trainers');
select throws_ok($$ select public.bewaar_dagdeel(pg_temp.lb('00000000-0000-0000-0000-000000000013'), null, current_date, null, 'Hoogaan', '00000000-0000-0000-0000-000000000003') $$,
                 'P0001', null, 'Alleen een trainer of opleider kan het dagdeel gegeven hebben');
select lives_ok($$ select public.bewaar_dagdeel(pg_temp.lb('00000000-0000-0000-0000-000000000013'), null, current_date, 'Paasweekend', 'Hoogaan bij 4 Bft', '00000000-0000-0000-0000-000000000012') $$,
                'De zeiler voegt een dagdeel toe en kiest de trainer');
select ok((select afgetekend_op is null from public.cwo5_dagdelen where leervraag = 'Hoogaan bij 4 Bft'), 'Door de zeiler ingevoerd: wacht op aftekenen');
select throws_ok($$ select public.teken_dagdeel_af((select id from public.cwo5_dagdelen where leervraag = 'Hoogaan bij 4 Bft')) $$, 'P0001', null,
                 'De zeiler tekent zelf niet af');
select lives_ok($$ select public.verwijder_dagdeel(public.bewaar_dagdeel(pg_temp.lb('00000000-0000-0000-0000-000000000013'), null, current_date, null, 'Foutje', '00000000-0000-0000-0000-000000000014')) $$,
                'Een niet-afgetekend dagdeel haalt de zeiler zelf weg (verkeerde trainer gekozen)');

select pg_temp.als('00000000-0000-0000-0000-000000000014');
select throws_ok($$ select public.teken_dagdeel_af((select id from public.cwo5_dagdelen where leervraag = 'Hoogaan bij 4 Bft')) $$, 'P0001', null,
                 'Een andere trainer tekent dit dagdeel niet af');

select pg_temp.als('00000000-0000-0000-0000-000000000012');
select lives_ok($$ select public.teken_dagdeel_af((select id from public.cwo5_dagdelen where leervraag = 'Hoogaan bij 4 Bft'), 'Mooi op hoogte gebleven.') $$,
                'De gekozen trainer tekent af, met een opmerking');
select is((select opmerking_aftekenen from public.cwo5_dagdelen where leervraag = 'Hoogaan bij 4 Bft'), 'Mooi op hoogte gebleven.', 'De opmerking staat bij het dagdeel');
select lives_ok($$ select public.bewaar_dagdeel(pg_temp.lb('00000000-0000-0000-0000-000000000013'), null, current_date, null, 'Starten', '00000000-0000-0000-0000-000000000012') $$,
                'Een trainer voegt bij een zeiler een dagdeel toe dat hij zelf gaf');
select ok((select afgetekend_door = '00000000-0000-0000-0000-000000000012' from public.cwo5_dagdelen where leervraag = 'Starten'),
          'Door de trainer zelf ingevoerd: meteen afgetekend');
select throws_ok($$ select public.bewaar_dagdeel(pg_temp.lb('00000000-0000-0000-0000-000000000013'), null, current_date, null, 'Namens Noor', '00000000-0000-0000-0000-000000000014') $$,
                 'P0001', null, 'Een trainer voert geen dagdeel in namens een andere trainer');
select throws_ok($$ select public.verwijder_dagdeel((select id from public.cwo5_dagdelen where leervraag = 'Starten')) $$, 'P0001', null,
                 'Een afgetekend dagdeel haal je niet weg');
select lives_ok($$ select public.trek_aftekening_in((select id from public.cwo5_dagdelen where leervraag = 'Starten')) $$,
                'De trainer draait zijn eigen aftekening terug');

select pg_temp.als('00000000-0000-0000-0000-000000000014');
select throws_ok($$ select public.trek_aftekening_in((select id from public.cwo5_dagdelen where leervraag = 'Hoogaan bij 4 Bft')) $$, 'P0001', null,
                 'Een andere trainer draait de aftekening niet terug');

select pg_temp.als('00000000-0000-0000-0000-000000000013');
select lives_ok($$ select public.verwijder_dagdeel((select id from public.cwo5_dagdelen where leervraag = 'Starten')) $$,
                'Na terugdraaien haalt de zeiler het dagdeel weg');

-- ---------------------------------------------------------------------
-- Opleider
-- ---------------------------------------------------------------------
select pg_temp.als('00000000-0000-0000-0000-000000000005');
select lives_ok($$ select public.zet_cwo5_opleider(pg_temp.lb('00000000-0000-0000-0000-000000000013'), '00000000-0000-0000-0000-000000000005') $$,
                'Opleider zet zichzelf als verantwoordelijk opleider');
select lives_ok($$ select public.trek_aftekening_in((select id from public.cwo5_dagdelen where leervraag = 'Hoogaan bij 4 Bft')) $$, 'Een opleider draait elke aftekening terug');
select lives_ok($$ select public.teken_dagdeel_af((select id from public.cwo5_dagdelen where leervraag = 'Hoogaan bij 4 Bft')) $$, 'Een opleider tekent elk dagdeel af');
select throws_ok($$ select public.cwo5_stap(pg_temp.lb('00000000-0000-0000-0000-000000000013'), 'intern') $$, 'P0001', null, 'Akkoord intern pas na twaalf dagdelen');
reset role;
insert into public.cwo5_dagdelen (logboek_id, datum, leervraag, trainer_id, afgetekend_door, afgetekend_op)
select pg_temp.lb('00000000-0000-0000-0000-000000000011'), current_date - g, 'Dagdeel ' || g, '00000000-0000-0000-0000-000000000012', '00000000-0000-0000-0000-000000000012', now()
from generate_series(1, 12) g;
insert into public.cwo5_extern (logboek_id, data, trainers, uitkomst, geregistreerd_door)
values (pg_temp.lb('00000000-0000-0000-0000-000000000011'), '5-6 jun', 'A, B', 'boven_niveau', '00000000-0000-0000-0000-000000000005');
set local role authenticated;
select pg_temp.als('00000000-0000-0000-0000-000000000005');
select throws_ok($$ select public.cwo5_stap(pg_temp.lb('00000000-0000-0000-0000-000000000011'), 'intern') $$, 'P0001', null,
                 'Akkoord intern vraagt eerst de verantwoordelijk opleider');
select lives_ok($$ select public.cwo5_stap(pg_temp.lb('00000000-0000-0000-0000-000000000011'), 'intern', '00000000-0000-0000-0000-000000000005');
                   select public.cwo5_stap(pg_temp.lb('00000000-0000-0000-0000-000000000011'), 'verstuurd');
                   select public.cwo5_stap(pg_temp.lb('00000000-0000-0000-0000-000000000011'), 'diploma') $$,
                'Opleider rondt het logboek van een TiO af');
select ok(exists (select 1 from public.module_status() s join public.deelnames d on d.id = s.deelname_id
                  where d.profiel_id = '00000000-0000-0000-0000-000000000011' and s.code = 'A' and s.status = 'afgerond' and s.procent = 100),
          'Bij een TiO sluit het CWO C-diploma module A af');
select ok((select count(*) >= 15 from public.cwo5_tijdlijn(pg_temp.lb('00000000-0000-0000-0000-000000000011'))), 'Alle stappen staan op de tijdlijn van het logboek');
select ok((select bool_or(soort = 'dagdeel afgetekend') from public.begeleidingsoverzicht()), 'Afgetekende dagdelen staan in het begeleidingsoverzicht');

select * from finish();
rollback;
