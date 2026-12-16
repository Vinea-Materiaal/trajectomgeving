-- =====================================================================
-- Testgegevens voor het TESTPROJECT (fvdivewsldvgftgrtwhi). NOOIT in het liveproject.
--
-- Gebruik: maak eerst in Supabase (Authentication → Users → Add user →
-- Create new user, "Auto Confirm User" aan) deze accounts aan:
--   tobias.verspeek+kaderlid@gmail.com     → Sanne de Vries (kaderlid)
--   tobias.verspeek+kaderlid2@gmail.com    → Daan Smit (kaderlid)
--   tobias.verspeek+hi@gmail.com           → Joris Bakker (HI, De Viking, mag ook C)
--   tobias.verspeek+hi2@gmail.com          → Emma Visser (HI, Us Hiem)
--   tobias.verspeek+opleider@gmail.com     → Laurens Mol (opleider)
--   tobias.verspeek+beheerder@gmail.com    → Merel Kok (beheerder)
-- Plak dit script daarna in de SQL Editor van het testproject en klik op Run.
-- Het script mag vaker draaien: het zet de testsituatie steeds opnieuw klaar
-- rond de datum van vandaag. Alle namen zijn verzonnen.
-- =====================================================================

do $$
declare
  v_ontbreekt text;
  k1 uuid; k2 uuid; h1 uuid; h2 uuid; op uuid; bh uuid;
  viking uuid; ushiem uuid;
  w_open uuid; w_dicht uuid;
begin
  -- 1. Bestaan alle accounts? (dit faalt ook in een project zonder deze testaccounts)
  select string_agg(e, ', ') into v_ontbreekt
  from unnest(array['kaderlid', 'kaderlid2', 'hi', 'hi2', 'opleider', 'beheerder']) as t(r),
       lateral (select 'tobias.verspeek+' || r || '@gmail.com') as x(e)
  where not exists (select 1 from auth.users where lower(email) = e);
  if v_ontbreekt is not null then
    raise exception 'Maak eerst deze accounts aan: %', v_ontbreekt;
  end if;

  select id into k1 from auth.users where lower(email) = 'tobias.verspeek+kaderlid@gmail.com';
  select id into k2 from auth.users where lower(email) = 'tobias.verspeek+kaderlid2@gmail.com';
  select id into h1 from auth.users where lower(email) = 'tobias.verspeek+hi@gmail.com';
  select id into h2 from auth.users where lower(email) = 'tobias.verspeek+hi2@gmail.com';
  select id into op from auth.users where lower(email) = 'tobias.verspeek+opleider@gmail.com';
  select id into bh from auth.users where lower(email) = 'tobias.verspeek+beheerder@gmail.com';

  -- 2. Profielen met verzonnen namen, en rollen
  insert into public.profielen (id, naam) values
    (k1, 'Sanne de Vries'), (k2, 'Daan Smit'), (h1, 'Joris Bakker'),
    (h2, 'Emma Visser'), (op, 'Laurens Mol'), (bh, 'Merel Kok')
  on conflict (id) do update set naam = excluded.naam, actief = true;

  delete from public.rollen where profiel_id in (k1, k2, h1, h2, op, bh);
  insert into public.rollen values
    (k1, 'kaderlid'), (k2, 'kaderlid'), (h1, 'hi'), (h2, 'hi'), (op, 'opleider'), (bh, 'beheerder');

  -- 3. Twee testweken: één die nu open is, één die al gesloten is
  delete from public.activiteiten where seizoen = 2027 and naam in ('Testweek (open)', 'Testweek (gesloten)');
  insert into public.activiteiten (seizoen, soort, naam, start, eind, open_tot)
  values (2027, 'zomerweek', 'Testweek (open)', current_date - 1, current_date + 6, current_date + 8)
  returning id into w_open;
  insert into public.activiteiten (seizoen, soort, naam, start, eind, open_tot)
  values (2027, 'zomerweek', 'Testweek (gesloten)', current_date - 21, current_date - 14, current_date - 12)
  returning id into w_dicht;

  select id into viking from public.locaties where naam = 'De Viking';
  select id into ushiem from public.locaties where naam = 'Us Hiem';

  -- 4. Coachplanning
  insert into public.inzet (activiteit_id, locatie_id, persoon_id, functie, coach_id) values
    (w_open,  viking, k1, 'kader', h1),   -- Sanne op De Viking, coach Joris
    (w_open,  viking, h1, 'hi',    null),
    (w_open,  ushiem, k2, 'kader', h2),   -- Daan op Us Hiem, coach Emma
    (w_open,  ushiem, h2, 'hi',    null),
    (w_dicht, viking, k2, 'kader', h1);   -- Daan eerder op De Viking bij Joris (week dicht)

  -- 5. Kadertrajecten en een begin van voortgang
  insert into public.deelnames (profiel_id, traject_id) values (k1, 'kader'), (k2, 'kader')
  on conflict do nothing;

  delete from public.hi_bevoegdheden where profiel_id in (h1, h2);
  insert into public.hi_bevoegdheden
  select h1, 2027, id from public.modules where traject_id = 'kader' and code = 'C';

  delete from public.clusterstand where deelname_id in (select id from public.deelnames where profiel_id in (k1, k2));
  insert into public.clusterstand (deelname_id, cluster_id, stand)
  select d.id, c.id, v.stand::public.stand
  from (values (k1, 'A', 2, 'beheerst'), (k1, 'A', 1, 'mee_bezig'), (k2, 'B', 1, 'beheerst'), (k2, 'D', 3, 'mee_bezig')) v(p, code, nr, stand)
  join public.deelnames d on d.profiel_id = v.p and d.traject_id = 'kader'
  join public.modules m on m.traject_id = 'kader' and m.code = v.code
  join public.clusters c on c.module_id = m.id and c.volgorde = v.nr;

  raise notice 'Testgegevens klaar: 6 accounts, open testweek t/m %', current_date + 8;
end $$;
