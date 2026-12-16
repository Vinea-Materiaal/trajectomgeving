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
-- Voor fase 2 (trainerstraject en CWO V), mogen er ook nog niet zijn:
--   tobias.verspeek+tio@gmail.com          → Bram Koster (TiO)
--   tobias.verspeek+trainer@gmail.com      → Sem Verbeek (trainer I4, ook examinator)
--   tobias.verspeek+cwo@gmail.com          → Fenna Vos (CWO V, geen TiO, geen rol nodig)
-- Een OiO-account is niet nodig: een OiO heeft dezelfde rechten als een opleider.
-- Plak dit script daarna in de SQL Editor van het testproject en klik op Run.
-- Het script mag vaker draaien: het zet de testsituatie steeds opnieuw klaar
-- rond de datum van vandaag. Alle namen zijn verzonnen.
-- =====================================================================

do $$
declare
  v_ontbreekt text;
  k1 uuid; k2 uuid; h1 uuid; h2 uuid; op uuid; bh uuid;
  t1 uuid; t2 uuid; c1 uuid; v_fase2 int := 0;
  w_weekend uuid; w_pasen uuid; d_t1 uuid; i_t1 uuid; lb uuid;
  viking uuid; ushiem uuid;
  w_open uuid; w_dicht uuid; w_volgende uuid; w_na uuid;
  d1 uuid; d2 uuid; i_sanne uuid;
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
  delete from public.activiteiten where seizoen = 2027
     and naam in ('Testweek (open)', 'Testweek (gesloten)', 'Testweek (volgende)', 'Test naseizoen');
  insert into public.activiteiten (seizoen, soort, naam, start, eind, open_tot)
  values (2027, 'zomerweek', 'Testweek (open)', current_date - 1, current_date + 6, current_date + 8)
  returning id into w_open;
  insert into public.activiteiten (seizoen, soort, naam, start, eind, open_tot)
  values (2027, 'zomerweek', 'Testweek (gesloten)', current_date - 21, current_date - 14, current_date - 12)
  returning id into w_dicht;
  insert into public.activiteiten (seizoen, soort, naam, start, eind, open_tot)
  values (2027, 'zomerweek', 'Testweek (volgende)', current_date + 9, current_date + 16, current_date + 18)
  returning id into w_volgende;
  insert into public.activiteiten (seizoen, soort, naam, start, eind, open_tot)
  values (2027, 'naseizoen', 'Test naseizoen', current_date + 40, current_date + 47, current_date + 49)
  returning id into w_na;

  select id into viking from public.locaties where naam = 'De Viking';
  select id into ushiem from public.locaties where naam = 'Us Hiem';

  -- 4. Coachplanning
  -- Sanne is zeilcoach, Daan schipper (functie per week, uit het rooster)
  insert into public.inzet (activiteit_id, locatie_id, persoon_id, functie, kaderfunctie, coach_id) values
    (w_open,     viking, k1, 'kader', 'zeilcoach', h1),   -- Sanne op De Viking, coach Joris
    (w_open,     viking, h1, 'hi',    null,        null),
    (w_open,     ushiem, k2, 'kader', 'schipper',  h2),   -- Daan op Us Hiem, coach Emma
    (w_open,     ushiem, h2, 'hi',    null,        null),
    (w_dicht,    viking, k2, 'kader', 'schipper',  h1),   -- Daan eerder op De Viking bij Joris (week dicht)
    (w_volgende, viking, k1, 'kader', 'zeilcoach', null), -- volgende week: nog geen coach gekozen
    (w_volgende, viking, h1, 'hi',    null,        null),
    (w_volgende, ushiem, k2, 'kader', 'schipper',  null),
    (w_volgende, ushiem, h2, 'hi',    null,        null),
    (w_na,       ushiem, k1, 'kader', 'zeilcoach', null), -- naseizoen
    (w_na,       ushiem, h2, 'hi',    null,        null);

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

  -- 6. Een paar situaties om mee te testen
  select id into d1 from public.deelnames where profiel_id = k1 and traject_id = 'kader';
  select id into d2 from public.deelnames where profiel_id = k2 and traject_id = 'kader';
  select id into i_sanne from public.inzet where activiteit_id = w_open and persoon_id = k1;

  delete from public.opmerkingen  where deelname_id in (d1, d2);
  delete from public.mijlpalen    where deelname_id in (d1, d2);
  delete from public.go_aanvragen where deelname_id in (d1, d2);
  delete from public.b4_traject   where deelname_id in (d1, d2);

  -- Sanne: één focuscluster met zelfbeoordeling, wacht op bevestiging door Joris
  insert into public.focus (inzet_id, cluster_id, zelf_stand, zelf_toelichting)
  select i_sanne, c.id, 'beheerst', 'Zelf de vaarbeslissing genomen bij windkracht 5 en dat uitgelegd aan de instructeurs.'
  from public.clusters c join public.modules m on m.id = c.module_id
  where m.traject_id = 'kader' and m.code = 'A' and c.volgorde = 1;
  insert into public.logboek (inzet_id, tekst, auteur_id)
  values (i_sanne, 'Eerste dag goed gestart. Morgen zelf de briefing op de steiger doen.', h1);
  insert into public.opmerkingen (deelname_id, tekst, auteur_id)
  values (d1, 'Sterke keuze om bij windkracht 5 de Optimisten binnen te houden en de kielboten wel te laten varen.', h1);

  -- Daan: module B afgerond, go-gesprek voor C gevraagd, B4 gestart met stap 1 afgetekend
  insert into public.mijlpalen (deelname_id, module_id, soort, door, op)
  select d2, id, 'afgerond', h1, now() - interval '13 days' from public.modules where traject_id = 'kader' and code = 'B';
  insert into public.go_aanvragen (deelname_id, module_id)
  select d2, id from public.modules where traject_id = 'kader' and code = 'C';
  insert into public.b4_traject (deelname_id, aangemeld_op, start_go_door, start_go_op)
  values (d2, now() - interval '40 days', op, now() - interval '30 days');
  insert into public.b4_stappen (deelname_id, stap, afgetekend_door, afgetekend_op)
  values (d2, 1, op, now() - interval '10 days');

  -- 7. Fase 2: alleen als de accounts al bestaan
  select id into t1 from auth.users where lower(email) = 'tobias.verspeek+tio@gmail.com';
  select id into t2 from auth.users where lower(email) = 'tobias.verspeek+trainer@gmail.com';
  select id into c1 from auth.users where lower(email) = 'tobias.verspeek+cwo@gmail.com';

  -- Opleidingsmomenten: een testweekend dat nu open is, en de momenten van 2027
  delete from public.activiteiten where seizoen = 2027
     and naam in ('Testweekend (open)', 'Paasweekend', 'Pre summer weekend', 'Meiopleiding 2027',
                  'Pinksterweekend', 'After summer weekend', 'Najaarsweekend');
  insert into public.activiteiten (seizoen, soort, naam, start, eind, open_tot, vast)
  values (2027, 'trainingsweekend', 'Testweekend (open)', current_date - 1, current_date + 1, current_date + 3, true)
  returning id into w_weekend;
  insert into public.activiteiten (seizoen, soort, naam, start, eind, open_tot, vast)
  values (2027, 'trainingsweekend', 'Paasweekend', '2027-03-25', '2027-03-29', '2027-03-31', true)
  returning id into w_pasen;
  insert into public.activiteiten (seizoen, soort, naam, start, eind, open_tot, vast) values
    (2027, 'trainingsweekend', 'Pre summer weekend',   '2027-04-16', '2027-04-18', '2027-04-20', false),
    (2027, 'meiopleiding',     'Meiopleiding 2027',    '2027-04-24', '2027-05-01', '2027-05-03', false),
    (2027, 'trainingsweekend', 'Pinksterweekend',      '2027-05-14', '2027-05-17', '2027-05-19', false),
    (2027, 'trainingsweekend', 'After summer weekend', '2027-09-17', '2027-09-19', '2027-09-21', true),
    (2027, 'trainingsweekend', 'Najaarsweekend',       '2027-10-01', '2027-10-03', '2027-10-05', false);

  if t1 is not null then
    insert into public.profielen (id, naam) values (t1, 'Bram Koster')
    on conflict (id) do update set naam = excluded.naam, actief = true;
    delete from public.rollen where profiel_id = t1;
    insert into public.rollen values (t1, 'tio');
    v_fase2 := v_fase2 + 1;

    -- Traject van een trainer: testweekend nu open (begeleider Sem als die er is), Paasweekend nog zonder begeleider
    insert into public.deelnames (profiel_id, traject_id) values (t1, 'trainer') on conflict do nothing;
    select id into d_t1 from public.deelnames where profiel_id = t1 and traject_id = 'trainer';
    delete from public.clusterstand where deelname_id = d_t1;
    delete from public.mijlpalen where deelname_id = d_t1;
    delete from public.opmerkingen where deelname_id = d_t1;
    insert into public.inzet (activiteit_id, locatie_id, persoon_id, functie, coach_id)
    values (w_weekend, ushiem, t1, 'tio', t2) returning id into i_t1;
    insert into public.inzet (activiteit_id, locatie_id, persoon_id, functie, coach_id)
    values (w_pasen, ushiem, t1, 'tio', null);
    insert into public.clusterstand (deelname_id, cluster_id, stand)
    select d_t1, c.id, v.stand::public.stand
    from (values ('A', 2, 'beheerst'), ('B', 1, 'beheerst'), ('B', 3, 'mee_bezig')) v(code, nr, stand)
    join public.modules m on m.traject_id = 'trainer' and m.code = v.code
    join public.clusters c on c.module_id = m.id and c.volgorde = v.nr;
    if t2 is not null then
      insert into public.focus (inzet_id, cluster_id, zelf_stand, zelf_toelichting)
      select i_t1, c.id, 'mee_bezig', 'De meeste trimkeuzes kan ik verklaren, voorspellen gaat nog lastig bij vlagerige wind.'
      from public.clusters c join public.modules m on m.id = c.module_id
      where m.traject_id = 'trainer' and m.code = 'A' and c.volgorde = 1;
    end if;

    -- CWO V-logboek van Bram: drie dagdelen afgetekend, één wacht op Sem
    delete from public.cwo5_logboeken where profiel_id = t1;
    insert into public.cwo5_logboeken (profiel_id, opleider_id, geopend_op) values (t1, op, now() - interval '60 days')
    returning id into lb;
    insert into public.cwo5_aftekenaars values (lb, op);
    if t2 is not null then
      insert into public.cwo5_aftekenaars values (lb, t2);
      insert into public.cwo5_dagdelen (logboek_id, datum, moment, leervraag, trainer_id, afgetekend_door, afgetekend_op) values
        (lb, current_date - 50, 'Trainingsweekend november', 'Hoogaan bij 4-5 Bft: trimmen op snelheid of op hoogte.', t2, t2, now() - interval '50 days'),
        (lb, current_date - 50, 'Trainingsweekend november', 'Starten: positie kiezen en op tijd vol snelheid over de lijn.', t2, t2, now() - interval '50 days'),
        (lb, current_date - 49, 'Trainingsweekend november', 'Rondingen boven- en benedenboei zonder snelheidsverlies.', op, op, now() - interval '49 days'),
        (lb, current_date, 'Testweekend (open)', 'Gijpen in harde wind, ook met spinnaker.', t2, null, null);
    end if;
  end if;

  if t2 is not null then
    insert into public.profielen (id, naam) values (t2, 'Sem Verbeek')
    on conflict (id) do update set naam = excluded.naam, actief = true;
    delete from public.rollen where profiel_id = t2;
    insert into public.rollen values (t2, 'trainer');
    v_fase2 := v_fase2 + 1;
  end if;

  if c1 is not null then
    insert into public.profielen (id, naam) values (c1, 'Fenna Vos')
    on conflict (id) do update set naam = excluded.naam, actief = true;
    delete from public.rollen where profiel_id = c1;  -- CWO V zonder TiO: geen rol nodig
    v_fase2 := v_fase2 + 1;
    -- CWO V-logboek van Fenna: één dagdeel afgetekend, één wacht op Sem
    delete from public.cwo5_logboeken where profiel_id = c1;
    insert into public.cwo5_logboeken (profiel_id, opleider_id, geopend_op) values (c1, op, now() - interval '40 days')
    returning id into lb;
    insert into public.cwo5_aftekenaars values (lb, op);
    if t2 is not null then
      insert into public.cwo5_aftekenaars values (lb, t2);
      insert into public.cwo5_dagdelen (logboek_id, datum, moment, leervraag, trainer_id, afgetekend_door, afgetekend_op) values
        (lb, current_date - 30, 'Trainingsweekend november', 'Hoogaan en snelheid in de Laser.', t2, t2, now() - interval '30 days'),
        (lb, current_date, 'Testweekend (open)', 'Starten en eerste kruisrak.', t2, null, null);
    end if;
  end if;

  raise notice 'Testgegevens klaar: 6 accounts (+% voor fase 2), open testweek t/m %', v_fase2, current_date + 8;
end $$;
