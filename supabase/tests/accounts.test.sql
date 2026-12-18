-- Accounts (18 december 2026): mensen beheren, naam, actief als label, uitnodiging.
-- Alles in één transactie, wordt teruggedraaid. Alle namen zijn verzonnen.

begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(17);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-000000000001', 'sanne@voorbeeld.test',   '{"naam":"Sanne de Vries"}'),
  ('00000000-0000-0000-0000-000000000003', 'joris@voorbeeld.test',   '{"naam":"Joris Bakker"}'),
  ('00000000-0000-0000-0000-000000000005', 'laurens@voorbeeld.test', '{"naam":"Laurens Mol"}'),
  ('00000000-0000-0000-0000-000000000006', 'merel@voorbeeld.test',   '{"naam":"Merel Kok"}');
insert into public.rollen values
  ('00000000-0000-0000-0000-000000000001', 'kaderlid'),
  ('00000000-0000-0000-0000-000000000003', 'hi'),
  ('00000000-0000-0000-0000-000000000005', 'opleider'),
  ('00000000-0000-0000-0000-000000000006', 'beheerder');

-- Een uitnodiging (zoals de Edge Function die doet): naam en wie uitnodigde staan in de metadata
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-000000000020', 'nieuw@voorbeeld.test',
   '{"naam":"Lotte Jansen","uitgenodigd_door":"00000000-0000-0000-0000-000000000005"}');
select is((select naam from public.profielen where id = '00000000-0000-0000-0000-000000000020'), 'Lotte Jansen', 'Nieuw account krijgt de naam uit de uitnodiging');
select is((select uitgenodigd_door from public.profielen where id = '00000000-0000-0000-0000-000000000020'),
          '00000000-0000-0000-0000-000000000005'::uuid, 'Bij het account staat wie uitnodigde');
insert into auth.users (id, email, raw_user_meta_data) values ('00000000-0000-0000-0000-000000000021', 'raar@voorbeeld.test', '{"uitgenodigd_door":"geen-uuid"}');
select is((select naam from public.profielen where id = '00000000-0000-0000-0000-000000000021'), 'raar', 'Zonder naam: het deel voor de @, en een rare uitnodiger breekt niets');

create function pg_temp.als(p uuid) returns void language sql as $$
  select set_config('request.jwt.claim.sub', p::text, true);
  select set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
$$;
set local role authenticated;

-- Kaderlid en HI mogen geen accounts beheren
select pg_temp.als('00000000-0000-0000-0000-000000000001');
select ok(not public.mag_accounts_beheren(), 'Een kaderlid beheert geen accounts');
select throws_ok($$ select * from public.mensen() $$, 'P0001', null, 'Een kaderlid ziet de lijst met mensen niet');
select throws_ok($$ select public.zet_actief('00000000-0000-0000-0000-000000000003', false) $$, 'P0001', null, 'Een kaderlid zet niemand inactief');
select lives_ok($$ select public.zet_naam('00000000-0000-0000-0000-000000000001', 'Sanne de Vries-Bos') $$, 'Iemand past de eigen naam aan');
select throws_ok($$ select public.zet_naam('00000000-0000-0000-0000-000000000003', 'Iemand anders') $$, 'P0001', null, 'Een kaderlid past geen andere naam aan');
select pg_temp.als('00000000-0000-0000-0000-000000000003');
select throws_ok($$ select public.account_bij_email('sanne@voorbeeld.test') $$, 'P0001', null, 'Een HI zoekt geen accounts op e-mail');

-- Opleider
select pg_temp.als('00000000-0000-0000-0000-000000000005');
select ok(public.mag_accounts_beheren(), 'Een opleider beheert accounts');
select is((select count(*) from public.mensen())::int, 6, 'Opleider ziet iedereen in Mensen');
select is((select email from public.mensen() where naam = 'Joris Bakker'), 'joris@voorbeeld.test', 'Met e-mailadres');
select is(public.account_bij_email(' SANNE@voorbeeld.test '), '00000000-0000-0000-0000-000000000001'::uuid, 'Bestaand account vinden op e-mail (hoofdletters en spaties maken niet uit)');
select lives_ok($$ select public.zet_actief('00000000-0000-0000-0000-000000000001', false) $$, 'Opleider zet een kaderlid op inactief');
select ok((select not actief and actief_gewijzigd_door = '00000000-0000-0000-0000-000000000005' from public.profielen where id = '00000000-0000-0000-0000-000000000001'),
          'Inactief, met wie het deed');

-- Inactief is een label: Sanne ziet haar eigen traject nog
select pg_temp.als('00000000-0000-0000-0000-000000000001');
select is((select count(*) from public.deelnames)::int, 1, 'Inactief kan nog steeds het eigen traject zien');

-- Beheerder
select pg_temp.als('00000000-0000-0000-0000-000000000006');
select lives_ok($$ select public.zet_actief('00000000-0000-0000-0000-000000000001', true) $$, 'Beheerder zet iemand weer op actief');

select * from finish();
rollback;
