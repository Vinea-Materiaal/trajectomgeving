-- =====================================================================
-- Testgegevens voor het TESTPROJECT (fvdivewsldvgftgrtwhi). NOOIT in het liveproject.
-- Datamodel v2 (17 december 2026): geen coachplanning of rooster meer.
-- Feedbackronde 4 (21 december 2026): geen go-aanvragen meer; afgeronde modules hebben alle clusters op beheerst.
--
-- Gebruik: maak eerst in Supabase (Authentication → Users → Add user →
-- Create new user, "Auto Confirm User" aan) deze accounts aan:
--   tobias.verspeek+kaderlid@gmail.com     → Sanne de Vries (kaderlid)
--   tobias.verspeek+kaderlid2@gmail.com    → Daan Smit (kaderlid)
--   tobias.verspeek+hi@gmail.com           → Joris Bakker (HI, met HI-traject)
--   tobias.verspeek+hi2@gmail.com          → Emma Visser (HI, met HI-traject)
--   tobias.verspeek+opleider@gmail.com     → Laurens Mol (opleider)
--   tobias.verspeek+beheerder@gmail.com    → Merel Kok (beheerder)
--   tobias.verspeek+tio@gmail.com          → Bram Koster (TiO én kaderlid) (mag nog ontbreken)
--   tobias.verspeek+trainer@gmail.com      → Sem Verbeek (trainer I4)   (mag nog ontbreken)
--   tobias.verspeek+cwo@gmail.com          → Fenna Vos (CWO C, geen TiO) (mag nog ontbreken)
-- Plak dit script daarna in de SQL Editor van het testproject en klik op Run.
-- Het script mag vaker draaien: het zet de testsituatie steeds opnieuw klaar
-- rond de datum van vandaag. Alle namen zijn verzonnen.
-- =====================================================================

do $$
declare
  v_ontbreekt text;
  k1 uuid; k2 uuid; h1 uuid; h2 uuid; op uuid; bh uuid; t1 uuid; t2 uuid; c1 uuid;
  d1 uuid; d2 uuid; d_t1 uuid; d_k1 uuid; lb uuid; v_extra int := 0;
  hj uuid; he uuid; sc uuid; r1 uuid;
begin
  -- 1. Bestaan de accounts? (dit faalt ook in een project zonder deze testaccounts)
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
  select id into t1 from auth.users where lower(email) = 'tobias.verspeek+tio@gmail.com';
  select id into t2 from auth.users where lower(email) = 'tobias.verspeek+trainer@gmail.com';
  select id into c1 from auth.users where lower(email) = 'tobias.verspeek+cwo@gmail.com';

  -- 2. Profielen met verzonnen namen en functies (kaderlid en TiO krijgen vanzelf hun traject)
  insert into public.profielen (id, naam)
  select x.id, x.naam from (values (k1, 'Sanne de Vries'), (k2, 'Daan Smit'), (h1, 'Joris Bakker'), (h2, 'Emma Visser'),
                                   (op, 'Laurens Mol'), (bh, 'Merel Kok'), (t1, 'Bram Koster'), (t2, 'Sem Verbeek'), (c1, 'Fenna Vos')) x(id, naam)
  where x.id is not null
  on conflict (id) do update set naam = excluded.naam, actief = true;

  delete from public.rollen where profiel_id in (k1, k2, h1, h2, op, bh, t1, t2, c1);
  insert into public.rollen
  select x.id, x.rol::public.rol from (values (k1, 'kaderlid'), (k2, 'kaderlid'), (h1, 'hi'), (h2, 'hi'), (op, 'opleider'),
                                              (bh, 'beheerder'), (t1, 'tio'), (t1, 'kaderlid'), (t2, 'trainer')) x(id, rol)
  where x.id is not null;
  -- Fenna volgt alleen CWO C en heeft geen functie nodig

  -- 3. Activiteiten: een week die nu loopt, een eerdere week en een eerder weekend, en de momenten van 2027
  delete from public.activiteiten where seizoen = 2027 and naam in (
    'Testweek (nu)', 'Testweek (eerder)', 'Testweekend (eerder)', 'Testweekend (overlap)',
    'Testweek (open)', 'Testweek (gesloten)', 'Testweek (volgende)', 'Test naseizoen', 'Testweekend (open)',
    'Paasweekend', 'Pre summer weekend', 'Meiopleiding 2027', 'Pinksterweekend', 'After summer weekend', 'Najaarsweekend');
  insert into public.activiteiten (seizoen, soort, naam, start, eind, vast) values
    (2027, 'zomerweek',        'Testweek (nu)',        current_date - 2,  current_date + 4,  true),
    (2027, 'zomerweek',        'Testweek (eerder)',    current_date - 21, current_date - 15, true),
    (2027, 'trainingsweekend', 'Testweekend (eerder)', current_date - 9,  current_date - 7,  true),
    -- valt samen met het einde van "Testweek (eerder)": om de keuze bij overlap te testen
    (2027, 'trainingsweekend', 'Testweekend (overlap)', current_date - 16, current_date - 15, true),
    (2027, 'trainingsweekend', 'Paasweekend',          '2027-03-25', '2027-03-29', true),
    (2027, 'trainingsweekend', 'Pre summer weekend',   '2027-04-16', '2027-04-18', false),
    (2027, 'meiopleiding',     'Meiopleiding 2027',    '2027-04-24', '2027-05-01', false),
    (2027, 'trainingsweekend', 'Pinksterweekend',      '2027-05-14', '2027-05-17', false),
    (2027, 'trainingsweekend', 'After summer weekend', '2027-09-17', '2027-09-19', true),
    (2027, 'trainingsweekend', 'Najaarsweekend',       '2027-10-01', '2027-10-03', false);

  select id into d1 from public.deelnames where profiel_id = k1 and traject_id = 'kader';
  select id into d2 from public.deelnames where profiel_id = k2 and traject_id = 'kader';
  select id into d_t1 from public.deelnames where profiel_id = t1 and traject_id = 'trainer';
  select id into d_k1 from public.deelnames where profiel_id = t1 and traject_id = 'kader';

  -- 4. Opruimen wat er al stond
  delete from public.registraties where deelname_id in (d1, d2, d_t1, d_k1) and reactie_op is null;
  delete from public.registraties where deelname_id in (d1, d2, d_t1, d_k1);
  delete from public.voortgang    where deelname_id in (d1, d2, d_t1, d_k1);
  delete from public.clusterstand where deelname_id in (d1, d2, d_t1, d_k1);
  delete from public.mijlpalen    where deelname_id in (d1, d2, d_t1, d_k1);
  delete from public.go_aanvragen where deelname_id in (d1, d2, d_t1, d_k1);
  delete from public.b4_traject   where deelname_id in (d1, d2);
  delete from public.cwo5_logboeken where profiel_id in (t1, c1);

  -- 5. Sanne: startgesprek met Joris, zelf A1 op "beheerst" gezet (nog niet bevestigd), A2 bevestigd door Joris
  insert into public.registraties (deelname_id, soort, label, datum, tekst, auteur_id) values
    (d1, 'gesprek', 'begin', current_date - 2, 'Startgesprek: deze week zelf de briefing op de steiger doen en de vaarbeslissing onderbouwen.', h1),
    (d1, 'opmerking', null, current_date - 1, 'Sterke keuze om bij windkracht 5 de Optimisten binnen te houden en de kielboten wel te laten varen.', h1),
    (d1, 'opmerking', null, current_date, 'Ik merk dat ik de rondes op het water nog vergeet als het druk is.', k1);
  insert into public.clusterstand (deelname_id, cluster_id, stand, gewijzigd_door, bevestigd_door, bevestigd_op, bevestigd_toelichting)
  select d1, c.id, v.stand::public.stand, v.door, v.bev, case when v.bev is not null then now() end, v.tl
  from (values (1, 'beheerst', k1, null::uuid, null), (2, 'mee_bezig', h1, h1, null)) v(nr, stand, door, bev, tl)
  join public.modules m on m.traject_id = 'kader' and m.code = 'A'
  join public.clusters c on c.module_id = m.id and c.volgorde = v.nr;
  insert into public.voortgang (deelname_id, cluster_id, van, naar, bevestigd, datum, door)
  select d1, c.id, null, v.stand::public.stand, v.bev, current_date - v.dagen, v.door
  from (values (1, 'beheerst', false, k1, 0), (2, 'mee_bezig', true, h1, 1)) v(nr, stand, bev, door, dagen)
  join public.modules m on m.traject_id = 'kader' and m.code = 'A'
  join public.clusters c on c.module_id = m.id and c.volgorde = v.nr;
  -- Sanne heeft module C helemaal zelf op "beheerst" gezet, nog niet bevestigd
  insert into public.clusterstand (deelname_id, cluster_id, stand, gewijzigd_door)
  select d1, c.id, 'beheerst', k1 from public.clusters c join public.modules m on m.id = c.module_id where m.traject_id = 'kader' and m.code = 'C';
  insert into public.voortgang (deelname_id, cluster_id, van, naar, bevestigd, datum, door)
  select d1, c.id, null, 'beheerst', false, current_date - 1, k1 from public.clusters c join public.modules m on m.id = c.module_id where m.traject_id = 'kader' and m.code = 'C';

  -- 6. Daan: in de eerdere week module A afgerond door Joris, B1 beheerst (bevestigd door Emma),
  --    C helemaal beheerst en bevestigd: "klaar voor de go" (na een gezakte PvB 4.4), module E vrijgegeven met stap 1 afgetekend
  insert into public.registraties (deelname_id, soort, label, datum, tekst, auteur_id) values
    (d2, 'gesprek', 'eind', current_date - 15, 'Eindgesprek: de organisatiefase als zeilcoach staat. Volgende stap: schipper.', h1),
    (d2, 'gesprek', 'tussen', current_date - 1, 'Daan vroeg om feedback op het aansturen van de kampstaf bij de avondactiviteit.', h2);
  insert into public.mijlpalen (deelname_id, module_id, soort, toelichting, door, op)
  select d2, id, 'afgerond', 'Organisatiefase ZC goed gedaan.', h1, now() - interval '15 days' from public.modules where traject_id = 'kader' and code = 'A';
  -- Een afgeronde module heeft alle clusters op beheerst (bevestigd)
  insert into public.clusterstand (deelname_id, cluster_id, stand, gewijzigd_door, bevestigd_door, bevestigd_op, bevestigd_toelichting)
  select d2, c.id, 'beheerst', h1, h1, now() - interval '15 days', 'Organisatiefase ZC goed gedaan.'
  from public.clusters c join public.modules m on m.id = c.module_id where m.traject_id = 'kader' and m.code = 'A';
  insert into public.clusterstand (deelname_id, cluster_id, stand, gewijzigd_door, bevestigd_door, bevestigd_op, bevestigd_toelichting)
  select d2, c.id, 'beheerst', h2, h2, now() - interval '1 day', 'Zelfstandig de dagplanning gemaakt en bijgestuurd.'
  from public.clusters c join public.modules m on m.id = c.module_id where m.traject_id = 'kader' and m.code = 'B' and c.volgorde = 1;
  insert into public.voortgang (deelname_id, cluster_id, van, naar, bevestigd, toelichting, datum, door)
  select d2, c.id, null, 'beheerst', true, 'Zelfstandig de dagplanning gemaakt en bijgestuurd.', current_date - 1, h2
  from public.clusters c join public.modules m on m.id = c.module_id where m.traject_id = 'kader' and m.code = 'B' and c.volgorde = 1;
  -- C: alle clusters beheerst en bevestigd, dus "klaar voor de go"
  insert into public.clusterstand (deelname_id, cluster_id, stand, gewijzigd_door, bevestigd_door, bevestigd_op, bevestigd_toelichting)
  select d2, c.id, 'beheerst', h2, h2, now() - interval '1 day', 'Gesprekken met de instructeurs zelfstandig gevoerd.'
  from public.clusters c join public.modules m on m.id = c.module_id where m.traject_id = 'kader' and m.code = 'C';
  insert into public.voortgang (deelname_id, cluster_id, van, naar, bevestigd, toelichting, datum, door)
  select d2, c.id, null, 'beheerst', true, 'Gesprekken met de instructeurs zelfstandig gevoerd.', current_date - 1, h2
  from public.clusters c join public.modules m on m.id = c.module_id where m.traject_id = 'kader' and m.code = 'C';
  -- Eerder al een go op C, maar PvB 4.4 niet gehaald (een opleider kan dat terugdraaien); C staat weer op "klaar voor de go"
  insert into public.mijlpalen (deelname_id, module_id, soort, toelichting, door, op,
                                uitslag, uitslag_toelichting, uitslag_door, uitslag_op, ingetrokken_door, ingetrokken_op)
  select d2, id, 'go', null, op, now() - interval '20 days',
         'gezakt', 'In het POP-gesprek bleef Daan te veel zelf aan het woord; de instructeur kwam niet tot eigen leerpunten.',
         op, now() - interval '16 days', op, now() - interval '16 days'
  from public.modules where traject_id = 'kader' and code = 'C';
  insert into public.b4_traject (deelname_id, vrijgegeven_door, vrijgegeven_op) values (d2, op, now() - interval '30 days');
  insert into public.b4_stappen (deelname_id, stap, afgetekend_door, afgetekend_op) values (d2, 1, op, now() - interval '10 days');

  -- 7. HI-traject van Joris en Emma: zelfscans op datum (groei zichtbaar), waar let ik op, reflectie, reactie
  select id into hj from public.deelnames where profiel_id = h1 and traject_id = 'hi';
  select id into he from public.deelnames where profiel_id = h2 and traject_id = 'hi';
  delete from public.hi_scans where deelname_id in (hj, he);
  delete from public.registraties where deelname_id in (hj, he);

  insert into public.hi_scans (deelname_id, datum, eerste_stap, door, op)
  values (hj, current_date - 60, 'Aan het begin van de week samen met zeilcoach en schipper de rolverdeling afspreken.', h1, now() - interval '60 days')
  returning id into sc;
  insert into public.hi_scan_modules (scan_id, module_id, niveau, focus)
  select sc, m.id, v.niveau::public.hi_niveau, v.focus
  from (values ('A', 'nieuw', true), ('B', 'ontwikkeling', true), ('C', 'goed', false), ('D', 'ontwikkeling', false)) v(code, niveau, focus)
  join public.modules m on m.traject_id = 'hi' and m.code = v.code;
  insert into public.hi_scans (deelname_id, datum, eerste_stap, door, op)
  values (hj, current_date - 3, 'Meer ruimte laten aan de schipper bij het kampgedeelte.', h1, now() - interval '3 days')
  returning id into sc;
  insert into public.hi_scan_modules (scan_id, module_id, niveau, focus)
  select sc, m.id, v.niveau::public.hi_niveau, v.focus
  from (values ('A', 'ontwikkeling', false), ('B', 'goed', true), ('C', 'goed', false), ('D', 'ontwikkeling', true)) v(code, niveau, focus)
  join public.modules m on m.traject_id = 'hi' and m.code = v.code;

  insert into public.hi_scans (deelname_id, datum, eerste_stap, door, op)
  values (he, current_date - 20, 'Moeilijke gesprekken eerst voorbereiden: doel, feiten, wat wil ik bereiken.', h2, now() - interval '20 days')
  returning id into sc;
  insert into public.hi_scan_modules (scan_id, module_id, niveau, focus)
  select sc, m.id, v.niveau::public.hi_niveau, v.focus
  from (values ('A', 'helpen', false), ('B', 'goed', false), ('C', 'ontwikkeling', false), ('D', 'nieuw', true)) v(code, niveau, focus)
  join public.modules m on m.traject_id = 'hi' and m.code = v.code;

  insert into public.registraties (deelname_id, soort, datum, tekst, auteur_id)
  values (hj, 'let_op', current_date - 2, 'Deze week let ik op: niet het werk van de schipper overnemen, maar vragen wat hij nodig heeft.', h1)
  returning id into r1;
  insert into public.registraties (deelname_id, soort, datum, tekst, auteur_id) values
    (hj, 'reflectie', current_date - 1, 'Bij de avondactiviteit liet ik het aan de schipper. Dat ging goed, al voelde het spannend.', h1);
  insert into public.registraties (deelname_id, soort, datum, tekst, auteur_id, reactie_op) values
    (hj, 'opmerking', current_date - 1, 'Herkenbaar. Wat hielp mij: vooraf samen afspreken wanneer ik wel ingrijp. Bel me als je wilt sparren.', h2, r1);
  insert into public.registraties (deelname_id, soort, datum, tekst, auteur_id) values
    (he, 'let_op', current_date - 2, 'Spanning tussen zeilcoach en schipper vroeg benoemen, buiten het zicht van de staf.', h2);

  -- 8. Bram (TiO) en Fenna (CWO C): alleen als de accounts al bestaan
  if t1 is not null then
    v_extra := v_extra + 1;
    insert into public.clusterstand (deelname_id, cluster_id, stand, gewijzigd_door, bevestigd_door, bevestigd_op, bevestigd_toelichting)
    select d_t1, c.id, v.stand::public.stand, coalesce(t2, op), coalesce(t2, op), now() - interval '8 days', v.tl
    from (values ('A', 2, 'beheerst', 'Theorie goed vertaald naar de praktijk.'), ('B', 1, 'mee_bezig', null)) v(code, nr, stand, tl)
    join public.modules m on m.traject_id = 'trainer' and m.code = v.code
    join public.clusters c on c.module_id = m.id and c.volgorde = v.nr;
    insert into public.voortgang (deelname_id, cluster_id, van, naar, bevestigd, toelichting, datum, door)
    select d_t1, c.id, null, v.stand::public.stand, true, v.tl, current_date - 8, coalesce(t2, op)
    from (values ('A', 2, 'beheerst', 'Theorie goed vertaald naar de praktijk.'), ('B', 1, 'mee_bezig', null)) v(code, nr, stand, tl)
    join public.modules m on m.traject_id = 'trainer' and m.code = v.code
    join public.clusters c on c.module_id = m.id and c.volgorde = v.nr;
    -- Bram is ook kaderlid: A afgerond, D helemaal beheerst met de go gegeven (Go Kampmanagement 4 open), B mee bezig
    insert into public.mijlpalen (deelname_id, module_id, soort, toelichting, door, op)
    select d_k1, id, 'afgerond', 'Organisatiefase ZC in de zomer goed gedraaid.', h1, now() - interval '120 days'
    from public.modules where traject_id = 'kader' and code = 'A';
    insert into public.clusterstand (deelname_id, cluster_id, stand, gewijzigd_door, bevestigd_door, bevestigd_op, bevestigd_toelichting)
    select d_k1, c.id, 'beheerst', h1, h1, now() - interval '120 days', 'Organisatiefase ZC in de zomer goed gedraaid.'
    from public.clusters c join public.modules m on m.id = c.module_id where m.traject_id = 'kader' and m.code = 'A';
    insert into public.clusterstand (deelname_id, cluster_id, stand, gewijzigd_door, bevestigd_door, bevestigd_op, bevestigd_toelichting)
    select d_k1, c.id, 'beheerst', h2, h2, now() - interval '10 days', 'Kampweek zelfstandig geleid.'
    from public.clusters c join public.modules m on m.id = c.module_id where m.traject_id = 'kader' and m.code = 'D';
    insert into public.voortgang (deelname_id, cluster_id, van, naar, bevestigd, toelichting, datum, door)
    select d_k1, c.id, null, 'beheerst', true, 'Kampweek zelfstandig geleid.', current_date - 10, h2
    from public.clusters c join public.modules m on m.id = c.module_id where m.traject_id = 'kader' and m.code = 'D';
    insert into public.mijlpalen (deelname_id, module_id, soort, toelichting, door, op)
    select d_k1, id, 'go', 'Klaar voor Kampmanagement 4.', op, now() - interval '6 days'
    from public.modules where traject_id = 'kader' and code = 'D';
    insert into public.clusterstand (deelname_id, cluster_id, stand, gewijzigd_door)
    select d_k1, c.id, 'mee_bezig', t1 from public.clusters c join public.modules m on m.id = c.module_id
    where m.traject_id = 'kader' and m.code = 'B' and c.volgorde = 1;
    insert into public.voortgang (deelname_id, cluster_id, van, naar, bevestigd, datum, door)
    select d_k1, c.id, null, 'mee_bezig', false, current_date - 2, t1 from public.clusters c join public.modules m on m.id = c.module_id
    where m.traject_id = 'kader' and m.code = 'B' and c.volgorde = 1;
    insert into public.registraties (deelname_id, soort, label, datum, tekst, auteur_id) values
      (d_k1, 'gesprek', 'begin', current_date - 2, 'Startgesprek: deze week de kampstaf aansturen bij de avondactiviteit.', h1);

    insert into public.registraties (deelname_id, soort, label, datum, tekst, auteur_id) values
      (d_t1, 'gesprek', 'overig', current_date - 8, 'Na de training: de opbouw was goed, de nabespreking mag korter.', coalesce(t2, op));

    -- CWO C-logboek van Bram: 10 dagdelen afgetekend en 1 dat op Sem wacht. Voegt Bram er nog één toe en tekent Sem
    -- beide af, dan zijn de 36 uur intern rond en kan een opleider de afronding helemaal doorlopen.
    -- Nog geen verantwoordelijk opleider: die kies je bij het akkoord op de 36 uur intern.
    insert into public.cwo5_logboeken (profiel_id, opleider_id, geopend_op) values (t1, null, now() - interval '90 days') returning id into lb;
    if t2 is not null then
      insert into public.cwo5_dagdelen (logboek_id, datum, moment, leervraag, trainer_id, afgetekend_door, afgetekend_op, opmerking_aftekenen)
      select lb, current_date - (80 - g * 6), 'Trainingsweekend',
             (array['Hoogaan bij 4-5 Bft: trimmen op snelheid of op hoogte.', 'Starten: positie kiezen en op tijd vol snelheid over de lijn.',
                    'Rondingen boven- en benedenboei zonder snelheidsverlies.', 'Gijpen in harde wind.', 'Spinnaker hijsen en strijken.',
                    'Ruimewindse koersen in golven.', 'Overstag in vlagerige wind.', 'Trimmen voor lichte wind.',
                    'Tactiek op het eerste kruisrak.', 'Zeilen op de doordraai.'])[g],
             case when g % 3 = 0 then op else t2 end, case when g % 3 = 0 then op else t2 end,
             now() - ((80 - g * 6) || ' days')::interval, case when g = 2 then 'Goede timing.' end
      from generate_series(1, 10) g;
      insert into public.cwo5_dagdelen (logboek_id, datum, moment, leervraag, trainer_id) values
        (lb, current_date - 8, 'Testweekend (eerder)', 'Gijpen in harde wind, ook met spinnaker.', t2);
    end if;
  end if;

  if t2 is not null then v_extra := v_extra + 1; end if;

  -- Fenna: het hele CWO C-logboek doorlopen (36 uur intern, externe training, verstuurd, diploma),
  -- zodat een opleider de stappen één voor één kan terugdraaien
  if c1 is not null then
    v_extra := v_extra + 1;
    insert into public.cwo5_logboeken (profiel_id, opleider_id, geopend_op, intern_akkoord_door, intern_akkoord_op,
                                       verstuurd_door, verstuurd_op, diploma_door, diploma_op)
    values (c1, op, now() - interval '120 days', op, now() - interval '30 days', op, now() - interval '12 days', op, now() - interval '5 days')
    returning id into lb;
    insert into public.cwo5_dagdelen (logboek_id, datum, moment, leervraag, trainer_id, afgetekend_door, afgetekend_op)
    select lb, current_date - (110 - g * 6), 'Trainingsweekend', 'Leervraag dagdeel ' || g || ': hoogaan, starten en rondingen in de Laser.',
           coalesce(t2, op), coalesce(t2, op), now() - ((110 - g * 6) || ' days')::interval
    from generate_series(1, 12) g;
    insert into public.cwo5_extern (logboek_id, data, trainers, uitkomst, terugkoppeling, geregistreerd_door, geregistreerd_op)
    values (lb, '7 en 8 november', 'Externe trainer A, Externe trainer B', 'boven_niveau', 'Gemiddeld boven niveau IV, sterk in de starts.', op,
            now() - interval '20 days');
  end if;

  raise notice 'Testgegevens klaar: 6 accounts (+% voor trainer, TiO en CWO C), lopende testweek t/m %', v_extra, current_date + 4;
end $$;
