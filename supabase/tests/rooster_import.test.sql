-- Rooster inladen: alleen opleiders, onbekende regels worden teruggemeld. Verzonnen namen.

begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(7);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-000000000001', 'sanne@voorbeeld.test',   '{"naam":"Sanne de Vries"}'),
  ('00000000-0000-0000-0000-000000000005', 'laurens@voorbeeld.test', '{"naam":"Laurens Mol"}');
insert into public.rollen values
  ('00000000-0000-0000-0000-000000000001', 'kaderlid'),
  ('00000000-0000-0000-0000-000000000005', 'opleider');
insert into public.activiteiten (seizoen, soort, naam, start, eind, open_tot)
values (2027, 'zomerweek', 'Week 3', '2027-07-17', '2027-07-24', '2027-07-26');

create function pg_temp.als(p uuid) returns void language sql as $$
  select set_config('request.jwt.claim.sub', p::text, true);
  select set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
$$;

set local role authenticated;

select pg_temp.als('00000000-0000-0000-0000-000000000001');
select throws_ok($$ select public.importeer_rooster(2027, '[]') $$, 'P0001', null, 'Een kaderlid kan het rooster niet inladen');

select pg_temp.als('00000000-0000-0000-0000-000000000005');
create temp table uitkomst as
select public.importeer_rooster(2027, '[
  {"email":"Sanne@Voorbeeld.test", "activiteit":"week 3", "locatie":"De Viking", "functie":"kader"},
  {"email":"onbekend@voorbeeld.test", "activiteit":"Week 3", "locatie":"De Viking", "functie":"kader"},
  {"email":"sanne@voorbeeld.test", "activiteit":"Week 9", "locatie":"Atlantis", "functie":"kader"}
]'::jsonb) as u;

select is((select (u ->> 'nieuw')::int from uitkomst), 1, 'Een goede regel wordt ingeladen (hoofdletters maken niet uit)');
select is((select jsonb_array_length(u -> 'niet_ingeladen') from uitkomst), 2, 'Foute regels worden teruggemeld');
select ok((select (u -> 'niet_ingeladen' -> 1 ->> 'reden') like '%onbekende locatie%' from uitkomst), 'De reden staat erbij');
select is((select count(*) from public.deelnames where profiel_id = '00000000-0000-0000-0000-000000000001')::int, 1,
          'Een kaderlid krijgt automatisch een kadertraject');

-- Coach kiezen, daarna opnieuw inladen: coach blijft staan
update public.inzet set coach_id = '00000000-0000-0000-0000-000000000005'
 where persoon_id = '00000000-0000-0000-0000-000000000001';
select is((select (public.importeer_rooster(2027, '[{"email":"sanne@voorbeeld.test","activiteit":"Week 3","locatie":"Us Hiem"}]') ->> 'bijgewerkt')::int),
          1, 'Opnieuw inladen werkt de regel bij');
select is((select coach_id from public.inzet where persoon_id = '00000000-0000-0000-0000-000000000001'),
          '00000000-0000-0000-0000-000000000005'::uuid, 'Een gekozen coach blijft staan na opnieuw inladen');

select * from finish();
rollback;
