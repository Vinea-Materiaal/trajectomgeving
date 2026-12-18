-- =====================================================================
-- Feedbackronde 3: testsessie met de opleiders (besluiten Tobias 18 december 2026)
--
-- 1. De go rondt een module niet meer af. Na de go staat er "Go PvB … open" (status pvb_open,
--    balk 100%). Een opleider of OiO zet daarna de uitslag:
--      geslaagd -> de module is afgerond;
--      gezakt   -> reden verplicht; de go vervalt, de module is weer "bezig" en er kan
--                  opnieuw een go-gesprek worden aangevraagd (of een opleider geeft opnieuw de go).
--    Geldt voor kader C (PvB 4.4), kader D (PvB KS4), trainer B (PvB 4.1), trainer D (PvB 4.8)
--    en module E (PvB 4.7). Trainer B en D krijgen daarom ook een go-aanvraag door de TiO.
--    Technisch: een gezakte go wordt als mijlpaal gesloten (ingetrokken_op gevuld, uitslag 'gezakt'),
--    zodat alle bestaande controles op "geldige mijlpaal" blijven kloppen.
-- 2. Afronden, go of akkoord terwijl nog niet alle clusters beheerst en bevestigd zijn: toelichting
--    verplicht, en alle clusters gaan op "beheerst" (bevestigd). Bij intrekken blijven ze staan.
-- 3. Begeleidingsoverzicht: filter op soort (registratie, voortgang, mijlpaal, dagdeel),
--    go-aanvragen en PvB-uitslagen erbij, en het logboek bij een afgetekend dagdeel.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Inhoud: trainer B en D krijgen een go, kader D heet PvB KS4
-- ---------------------------------------------------------------------
update public.modules set afsluiting = 'go' where traject_id = 'trainer' and code in ('B', 'D');
update public.modules set pvb = 'PvB KS4' where traject_id = 'kader' and code = 'D';

-- ---------------------------------------------------------------------
-- 2. PvB-uitslag op de go
-- ---------------------------------------------------------------------
-- Deze migratie mag vaker draaien (in het testproject is ze eerst met de hand in de SQL Editor gezet).
do $$ begin
  if not exists (select 1 from pg_type where typname = 'pvb_uitslag' and typnamespace = 'public'::regnamespace) then
    create type public.pvb_uitslag as enum ('geslaagd', 'gezakt');
  end if;
end $$;

alter table public.mijlpalen
  add column if not exists uitslag             public.pvb_uitslag,
  add column if not exists uitslag_toelichting text check (length(uitslag_toelichting) <= 2000),
  add column if not exists uitslag_door        uuid references public.profielen (id),
  add column if not exists uitslag_op          timestamptz;
alter table public.mijlpalen drop constraint if exists mijlpalen_uitslag_bij_go;
alter table public.mijlpalen drop constraint if exists mijlpalen_gezakt_met_reden;
alter table public.mijlpalen
  add constraint mijlpalen_uitslag_bij_go check (uitslag is null or soort = 'go'),
  add constraint mijlpalen_gezakt_met_reden check (uitslag is distinct from 'gezakt' or nullif(trim(uitslag_toelichting), '') is not null);
comment on column public.mijlpalen.uitslag is 'Uitslag van de PvB na een go. Gezakt sluit de go (ingetrokken_op gevuld); geslaagd rondt de module af.';

-- Uitslag zetten: alleen een opleider of OiO
create or replace function public.geef_pvb_uitslag(p_mijlpaal uuid, p_uitslag public.pvb_uitslag, p_toelichting text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_mp public.mijlpalen; v_tl text := nullif(trim(p_toelichting), '');
begin
  if not public.is_opleider() then raise exception 'De uitslag van een PvB zet alleen een opleider of OiO'; end if;
  select * into v_mp from public.mijlpalen where id = p_mijlpaal;
  if not found or v_mp.ingetrokken_op is not null then raise exception 'Deze go bestaat niet (meer)'; end if;
  if v_mp.soort <> 'go' then raise exception 'Een uitslag hoort bij een go'; end if;
  if v_mp.uitslag is not null then raise exception 'De uitslag is al gezet'; end if;
  if p_uitslag = 'gezakt' and v_tl is null then raise exception 'Schrijf kort waarom de PvB niet is gehaald'; end if;

  update public.mijlpalen
     set uitslag = p_uitslag, uitslag_toelichting = v_tl, uitslag_door = auth.uid(), uitslag_op = now(),
         ingetrokken_door = case when p_uitslag = 'gezakt' then auth.uid() end,
         ingetrokken_op   = case when p_uitslag = 'gezakt' then now() end
   where id = p_mijlpaal;
end $$;

-- "Geslaagd" terugdraaien (vergissing): de go staat dan weer open
create or replace function public.trek_uitslag_in(p_mijlpaal uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_opleider() then raise exception 'Alleen een opleider of OiO draait een uitslag terug'; end if;
  update public.mijlpalen set uitslag = null, uitslag_toelichting = null, uitslag_door = null, uitslag_op = null
   where id = p_mijlpaal and uitslag = 'geslaagd' and ingetrokken_op is null;
  if not found then raise exception 'Er is geen uitslag "geslaagd" om terug te draaien'; end if;
end $$;

-- ---------------------------------------------------------------------
-- 3. Afronden in één keer: alle clusters op "beheerst" (bevestigd)
-- ---------------------------------------------------------------------
create or replace function public.sluit_module_af(p_deelname uuid, p_module uuid, p_toelichting text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_mod public.modules; v_d public.deelnames; v_id uuid; v_c record; v_tl text := nullif(trim(p_toelichting), '');
begin
  select * into v_mod from public.modules where id = p_module;
  if not found then raise exception 'Onbekende module'; end if;
  select * into v_d from public.deelnames where id = p_deelname;
  if not found then raise exception 'Onbekende deelname'; end if;
  if v_mod.traject_id <> v_d.traject_id then raise exception 'Deze module hoort niet bij dit traject'; end if;
  if exists (select 1 from public.mijlpalen where deelname_id = p_deelname and module_id = p_module and ingetrokken_op is null) then
    raise exception 'Deze module is al afgerond of heeft al een go';
  end if;

  if v_mod.afsluiting = 'stappen' then
    raise exception 'Deze module sluit je af via de vier stappen';
  elsif v_mod.afsluiting = 'geen' then
    raise exception 'Dit traject heeft geen afronding';
  elsif v_mod.afsluiting = 'akkoord' then
    if not public.is_opleider() then raise exception 'Akkoord op deze module geeft alleen een opleider of OiO'; end if;
    if v_d.traject_id = 'trainer' and v_mod.code = 'A' then
      raise exception 'Module A rond je af door het CWO C-diploma te registreren in het logboek';
    end if;
  elsif v_mod.afsluiting = 'go' then
    if not public.is_opleider() then raise exception 'De go op deze module geeft alleen een opleider of OiO'; end if;
  else
    if not public.is_begeleider(p_deelname) then
      raise exception 'Deze module rondt een HI of opleider af';
    end if;
  end if;

  -- Staat nog niet alles op "beheerst" en bevestigd? Dan in één keer naar 100%, met een reden.
  if exists (select 1 from public.clusters c
             left join public.clusterstand cs on cs.cluster_id = c.id and cs.deelname_id = p_deelname
             where c.module_id = p_module and (cs.stand is distinct from 'beheerst' or cs.bevestigd_op is null)) then
    if v_tl is null then
      raise exception 'Je zet de hele module op 100%%: schrijf kort waarom';
    end if;
    for v_c in
      select c.id, cs.stand from public.clusters c
      left join public.clusterstand cs on cs.cluster_id = c.id and cs.deelname_id = p_deelname
      where c.module_id = p_module and (cs.stand is distinct from 'beheerst' or cs.bevestigd_op is null)
    loop
      insert into public.clusterstand (deelname_id, cluster_id, stand, gewijzigd_door, gewijzigd_op,
                                       bevestigd_door, bevestigd_op, bevestigd_toelichting)
      values (p_deelname, v_c.id, 'beheerst', auth.uid(), now(), auth.uid(), now(), v_tl)
      on conflict (deelname_id, cluster_id) do update
        set stand = 'beheerst', gewijzigd_door = excluded.gewijzigd_door, gewijzigd_op = excluded.gewijzigd_op,
            bevestigd_door = excluded.bevestigd_door, bevestigd_op = excluded.bevestigd_op,
            bevestigd_toelichting = excluded.bevestigd_toelichting;
      insert into public.voortgang (deelname_id, cluster_id, van, naar, bevestigd, toelichting, door)
      values (p_deelname, v_c.id, v_c.stand, 'beheerst', true, v_tl, auth.uid());
    end loop;
  end if;

  insert into public.mijlpalen (deelname_id, module_id, soort, toelichting, door)
  values (p_deelname, p_module, case when v_mod.afsluiting = 'go' then 'go' else 'afgerond' end::public.mijlpaal_soort,
          v_tl, auth.uid())
  returning id into v_id;

  update public.go_aanvragen set status = 'afgehandeld', afgehandeld_door = auth.uid()
   where deelname_id = p_deelname and module_id = p_module and status <> 'afgehandeld';
  return v_id;
end $$;

-- Module E: na de vier stappen geeft de opleider de go voor PvB 4.7 (daarna de uitslag)
create or replace function public.rond_b4_af(p_deelname uuid, p_toelichting text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_module uuid; v_id uuid;
begin
  if not public.is_opleider() then raise exception 'De go op module E geeft alleen een opleider of OiO'; end if;
  select m.id into v_module from public.modules m join public.deelnames d on d.traject_id = m.traject_id
   where d.id = p_deelname and m.afsluiting = 'stappen';
  if v_module is null then raise exception 'Geen module E in dit traject'; end if;
  if (select count(*) from public.b4_stappen where deelname_id = p_deelname) < 4 then
    raise exception 'Eerst alle vier stappen aftekenen';
  end if;
  if exists (select 1 from public.mijlpalen where deelname_id = p_deelname and module_id = v_module and ingetrokken_op is null) then
    raise exception 'Op module E is de go al gegeven';
  end if;
  insert into public.mijlpalen (deelname_id, module_id, soort, toelichting, door)
  values (p_deelname, v_module, 'go', nullif(trim(p_toelichting), ''), auth.uid())
  returning id into v_id;
  return v_id;
end $$;

-- ---------------------------------------------------------------------
-- 4. Modulestatus: nieuwe status pvb_open en de acties uitslag / uitslag_terug
-- ---------------------------------------------------------------------
create or replace function public.module_status(p_deelname uuid default null)
returns table (deelname_id uuid, module_id uuid, code text, status text, beheerst int, bezig int, totaal int,
               procent int, mijlpaal_id uuid, mijlpaal_soort text, afgerond_op timestamptz, afgerond_door text,
               niet_bevestigd int, acties text[])
language sql stable security definer set search_path = '' as $$
  with d as (
    select dn.*, dn.profiel_id = auth.uid() as zelf, public.is_begeleider(dn.id) as beg
    from public.deelnames dn
    where (p_deelname is null or dn.id = p_deelname) and dn.traject_id <> 'hi' and public.mag_inzien(dn.profiel_id, dn.traject_id)
  ),
  basis as (
    select d.id as deelname_id, d.traject_id, d.zelf, d.beg, m.id as module_id, m.code, m.afsluiting, m.volgorde,
           mp.id as mijlpaal_id, mp.soort::text as mijlpaal_soort, mp.door as afgerond_door_id, mp.uitslag::text as uitslag,
           case when mp.uitslag = 'geslaagd' then mp.uitslag_op else mp.op end as afgerond_op,
           case when mp.uitslag = 'geslaagd' then mp.uitslag_door else mp.door end as status_door,
           mp.soort = 'go' and mp.uitslag is null as pvb_open,
           b.deelname_id is not null as vrijgegeven,
           (select count(*) from public.b4_stappen s where s.deelname_id = d.id)::int as stappen,
           (select count(*) from public.clusters c where c.module_id = m.id)::int as n_cl,
           (select count(*) from public.clusterstand cs join public.clusters c on c.id = cs.cluster_id
             where cs.deelname_id = d.id and c.module_id = m.id and cs.stand = 'beheerst')::int as n_beh,
           (select count(*) from public.clusterstand cs join public.clusters c on c.id = cs.cluster_id
             where cs.deelname_id = d.id and c.module_id = m.id and cs.stand = 'mee_bezig')::int as n_bez,
           (select count(*) from public.clusterstand cs join public.clusters c on c.id = cs.cluster_id
             where cs.deelname_id = d.id and c.module_id = m.id and cs.stand <> 'nog_niet' and cs.bevestigd_op is null)::int as n_nb,
           (select count(*) from public.clusterstand cs join public.clusters c on c.id = cs.cluster_id
             where cs.deelname_id = d.id and c.module_id = m.id and cs.stand = 'beheerst' and cs.bevestigd_op is not null)::int as n_bev,
           exists (select 1 from public.go_aanvragen g where g.deelname_id = d.id and g.module_id = m.id and g.status = 'open') as gevraagd
    from d
    join public.modules m on m.traject_id = d.traject_id
    left join public.mijlpalen mp on mp.deelname_id = d.id and mp.module_id = m.id and mp.ingetrokken_op is null
    left join public.b4_traject b on b.deelname_id = d.id and m.afsluiting = 'stappen'
  )
  select x.deelname_id, x.module_id, x.code,
         case when x.mijlpaal_id is not null and x.pvb_open then 'pvb_open'
              when x.mijlpaal_id is not null then 'afgerond'
              when x.afsluiting = 'stappen' then case when x.vrijgegeven then 'bezig' else 'niet_vrijgegeven' end
              when x.n_beh + x.n_bez > 0 then 'bezig'
              else 'niet_gestart' end,
         case when x.afsluiting = 'stappen' then x.stappen else x.n_beh end,
         case when x.afsluiting = 'stappen' then (x.vrijgegeven and x.stappen < 4 and x.mijlpaal_id is null)::int else x.n_bez end,
         case when x.afsluiting = 'stappen' then 4 else x.n_cl end,
         case when x.mijlpaal_id is not null then 100
              when x.afsluiting = 'stappen' then x.stappen * 25
              when x.n_cl = 0 then 0
              else round(100.0 * x.n_beh / x.n_cl)::int end,
         x.mijlpaal_id, x.mijlpaal_soort, x.afgerond_op,
         (select naam from public.profielen p where p.id = x.status_door),
         x.n_nb,
         array_remove(array[
           case when x.mijlpaal_id is null and x.afsluiting = 'coach' and x.beg then 'afronden' end,
           case when x.mijlpaal_id is null and x.afsluiting = 'go' and public.is_opleider() then 'go_geven' end,
           case when x.mijlpaal_id is null and x.afsluiting = 'akkoord' and public.is_opleider()
                     and not (x.traject_id = 'trainer' and x.code = 'A') then 'akkoord' end,
           case when x.mijlpaal_id is not null and x.pvb_open and public.is_opleider() then 'uitslag' end,
           case when x.mijlpaal_id is not null and x.uitslag = 'geslaagd' and public.is_opleider() then 'uitslag_terug' end,
           case when x.mijlpaal_id is not null and x.uitslag is null and (public.is_opleider() or x.afgerond_door_id = auth.uid()) then 'intrekken' end,
           case when x.mijlpaal_id is null and x.afsluiting = 'go' and x.zelf and not x.gevraagd and x.n_cl > 0 and x.n_bev = x.n_cl then 'go_aanvragen' end,
           case when x.mijlpaal_id is null and x.afsluiting = 'go' and x.gevraagd then 'go_gevraagd' end,
           case when x.afsluiting = 'stappen' and not x.vrijgegeven and public.is_opleider() then 'vrijgeven' end,
           case when x.afsluiting = 'stappen' and x.vrijgegeven and x.stappen = 0 and public.is_opleider() then 'vrijgave_intrekken' end,
           case when x.afsluiting = 'stappen' and x.vrijgegeven and x.stappen < 4 and public.is_opleider() then 'stap_aftekenen' end,
           case when x.afsluiting = 'stappen' and x.stappen > 0 and x.mijlpaal_id is null and public.is_opleider() then 'stap_terug' end,
           case when x.afsluiting = 'stappen' and x.stappen = 4 and x.mijlpaal_id is null and public.is_opleider() then 'b4_afronden' end,
           case when x.mijlpaal_id is null and x.afsluiting <> 'stappen' and x.beg and x.n_nb > 0 then 'bevestigen' end
         ], null)
  from basis x
  order by x.deelname_id, x.volgorde;
$$;

-- ---------------------------------------------------------------------
-- 5. Tijdlijn: go, uitslag (geslaagd / gezakt met reden)
-- ---------------------------------------------------------------------
create or replace function public.tijdlijn(p_deelname uuid, p_soort text default null, p_activiteit uuid default null,
                                p_van date default null, p_tot date default null)
returns table (op timestamptz, datum date, soort text, label text, wie text, tekst text, mijlpaal boolean,
               bewerkt boolean, later boolean, niet_bevestigd boolean, registratie_id uuid, eigen boolean,
               activiteit_id uuid, activiteit text)
language sql stable security definer set search_path = '' as $$
  with d as (
    select id, profiel_id, traject_id from public.deelnames
    where id = p_deelname and public.mag_inzien(profiel_id, traject_id)
  ),
  regels as (
    select r.aangemaakt_op as op, r.datum, r.soort::text as soort, r.label::text as label, r.auteur_id as door,
           r.tekst, false as mijlpaal, r.bewerkt_op is not null as bewerkt, r.id as registratie_id,
           r.activiteit_id, false as niet_bevestigd
    from public.registraties r join d on d.id = r.deelname_id
    union all
    select v.op, v.datum, 'voortgang', null, v.door,
           m.code || ' · ' || c.naam || ': '
           || case when v.van is not distinct from v.naar then 'bevestigd op "' || replace(v.naar::text, '_', ' ') || '"'
                   else coalesce('"' || replace(v.van::text, '_', ' ') || '" → ', '') || '"' || replace(v.naar::text, '_', ' ') || '"' end
           || '.' || coalesce(' ' || v.toelichting, ''),
           v.naar = 'beheerst' and v.bevestigd, false, null, v.activiteit_id,
           not v.bevestigd and not exists (select 1 from public.voortgang w
                                           where w.deelname_id = v.deelname_id and w.cluster_id = v.cluster_id
                                             and w.op > v.op)
                           and exists (select 1 from public.clusterstand cs
                                       where cs.deelname_id = v.deelname_id and cs.cluster_id = v.cluster_id and cs.bevestigd_op is null)
    from public.voortgang v join d on d.id = v.deelname_id
    join public.clusters c on c.id = v.cluster_id join public.modules m on m.id = c.module_id
    union all
    select mp.op, mp.op::date, 'mijlpaal', null, mp.door,
           case when mo.afsluiting = 'akkoord' and mo.code = 'A' and d.traject_id = 'trainer' then 'CWO C-diploma geregistreerd (module A).'
                when mo.afsluiting = 'akkoord' then 'Akkoord op module ' || mo.code || coalesce(' (' || mo.pvb || ')', '') || '.'
                when mp.soort = 'go' then 'Go op module ' || mo.code || coalesce(': ' || mo.pvb || ' kan worden afgenomen', '') || '.'
                else 'Module ' || mo.code || ' afgerond.' end
           || coalesce(' ' || nullif(trim(mp.toelichting), ''), ''),
           true, false, null, public.activiteit_bij(mp.op::date), false
    from public.mijlpalen mp join d on d.id = mp.deelname_id join public.modules mo on mo.id = mp.module_id
    union all
    select mp.uitslag_op, mp.uitslag_op::date, 'uitslag', null, mp.uitslag_door,
           case when mp.uitslag = 'geslaagd'
                then coalesce(mo.pvb, 'PvB') || ' geslaagd. Module ' || mo.code || ' afgerond.' || coalesce(' ' || mp.uitslag_toelichting, '')
                else coalesce(mo.pvb, 'PvB') || ' niet gehaald: ' || mp.uitslag_toelichting
                     || case when mo.afsluiting = 'go' then ' Een nieuw go-gesprek kan worden aangevraagd.' else '' end end,
           mp.uitslag = 'geslaagd', false, null, public.activiteit_bij(mp.uitslag_op::date), false
    from public.mijlpalen mp join d on d.id = mp.deelname_id join public.modules mo on mo.id = mp.module_id
    where mp.uitslag is not null
    union all
    select mp.ingetrokken_op, mp.ingetrokken_op::date, 'ingetrokken', null, mp.ingetrokken_door,
           case when mp.soort = 'go' then 'Go op module ' || mo.code else 'Afronding van module ' || mo.code end || ' ingetrokken.',
           false, false, null, public.activiteit_bij(mp.ingetrokken_op::date), false
    from public.mijlpalen mp join d on d.id = mp.deelname_id join public.modules mo on mo.id = mp.module_id
    where mp.ingetrokken_op is not null and mp.uitslag is distinct from 'gezakt'
    union all
    select g.aangevraagd_op, g.aangevraagd_op::date, 'go-aanvraag', null, d.profiel_id,
           'Go-gesprek aangevraagd voor module ' || mo.code || coalesce(' (' || mo.pvb || ')', '') || '.' || coalesce(' ' || nullif(trim(g.toelichting), ''), ''),
           false, false, null, public.activiteit_bij(g.aangevraagd_op::date), false
    from public.go_aanvragen g join d on d.id = g.deelname_id join public.modules mo on mo.id = g.module_id
    union all
    select b.vrijgegeven_op, b.vrijgegeven_op::date, 'b4', null, b.vrijgegeven_door,
           'Module E (Beoordelaar 4) vrijgegeven.', true, false, null, public.activiteit_bij(b.vrijgegeven_op::date), false
    from public.b4_traject b join d on d.id = b.deelname_id
    union all
    select s.afgetekend_op, s.afgetekend_op::date, 'b4', null, s.afgetekend_door,
           'Module E: stap ' || s.stap || ' (' ||
           (array['Meekijken', 'Samen beoordelen en onderdelen uitvoeren', 'Onder auspiciën afnemen', 'Portfolio en PvB 4.7 afronden'])[s.stap]
           || ') afgetekend.', false, false, null, public.activiteit_bij(s.afgetekend_op::date), false
    from public.b4_stappen s join d on d.id = s.deelname_id
  )
  select r.op, r.datum, r.soort, r.label,
         coalesce(p.naam, 'Onbekend') || coalesce(nullif(' · ' || public.rol_label(r.door, d.profiel_id, d.traject_id), ' · '), ''),
         r.tekst, r.mijlpaal, r.bewerkt,
         r.soort in ('gesprek', 'opmerking', 'voortgang') and a.id is not null and r.op::date > a.eind,
         r.niet_bevestigd, r.registratie_id, r.door = auth.uid(), a.id, a.naam
  from regels r cross join d
  left join public.profielen p on p.id = r.door
  left join public.activiteiten a on a.id = r.activiteit_id
  where (p_soort is null or r.soort = p_soort
         or (p_soort = 'registratie' and r.soort in ('gesprek', 'opmerking'))
         or (p_soort = 'mijlpaal' and r.soort in ('mijlpaal', 'uitslag', 'ingetrokken', 'go-aanvraag', 'b4')))
    and (p_activiteit is null or r.activiteit_id = p_activiteit)
    and (p_van is null or r.datum >= p_van)
    and (p_tot is null or r.datum <= p_tot)
  order by r.datum desc, r.op desc;
$$;

-- ---------------------------------------------------------------------
-- 6. Begeleidingsoverzicht (in de app: Terugblik)
--    Nieuw: categorie + filter p_soort, go-aanvragen (door het kaderlid zelf), PvB-uitslagen,
--    logboek_id bij een afgetekend dagdeel (zodat de naam een link wordt).
-- ---------------------------------------------------------------------
drop function if exists public.begeleidingsoverzicht(date, date, uuid, uuid, text, uuid);
drop function if exists public.begeleidingsoverzicht(date, date, uuid, uuid, text, uuid, text);
create function public.begeleidingsoverzicht(p_van date default null, p_tot date default null, p_auteur uuid default null,
                                             p_persoon uuid default null, p_traject text default null, p_activiteit uuid default null,
                                             p_soort text default null)
returns table (op timestamptz, datum date, auteur_id uuid, auteur text, persoon_id uuid, persoon text, traject text,
               deelname_id uuid, logboek_id uuid, activiteit text, categorie text, soort text, tekst text)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if not public.is_opleider() then raise exception 'Dit overzicht is alleen voor opleiders'; end if;
  return query
  with ev as (
    select r.aangemaakt_op as op, r.datum, r.auteur_id as door, d.profiel_id as persoon, d.traject_id as traject,
           d.id as deelname, null::uuid as logboek, r.activiteit_id as act, 'registratie' as cat,
           r.soort::text || coalesce(' (' || r.label::text || ')', '') as soort, r.tekst, false as eigen_ok
    from public.registraties r join public.deelnames d on d.id = r.deelname_id
    union all
    select v.op, v.datum, v.door, d.profiel_id, d.traject_id, d.id, null, v.activiteit_id, 'voortgang', 'clusterstand',
           m.code || ' · ' || c.naam || ': ' || replace(v.naar::text, '_', ' ') || case when v.bevestigd then ' (bevestigd)' else '' end
           || coalesce('. ' || v.toelichting, ''), false
    from public.voortgang v join public.deelnames d on d.id = v.deelname_id
    join public.clusters c on c.id = v.cluster_id join public.modules m on m.id = c.module_id
    union all
    select mp.op, mp.op::date, mp.door, d.profiel_id, d.traject_id, d.id, null, public.activiteit_bij(mp.op::date), 'mijlpaal',
           case when mp.soort = 'go' then 'go gegeven' when m.afsluiting = 'akkoord' then 'akkoord' else 'afgerond' end,
           'Module ' || m.code || coalesce(' (' || m.pvb || ')', '') || coalesce('. ' || mp.toelichting, ''), false
    from public.mijlpalen mp join public.deelnames d on d.id = mp.deelname_id join public.modules m on m.id = mp.module_id
    union all
    select mp.uitslag_op, mp.uitslag_op::date, mp.uitslag_door, d.profiel_id, d.traject_id, d.id, null,
           public.activiteit_bij(mp.uitslag_op::date), 'mijlpaal', mp.uitslag::text,
           'Module ' || m.code || coalesce(' (' || m.pvb || ')', '') || coalesce('. ' || mp.uitslag_toelichting, ''), false
    from public.mijlpalen mp join public.deelnames d on d.id = mp.deelname_id join public.modules m on m.id = mp.module_id
    where mp.uitslag is not null
    union all
    select g.aangevraagd_op, g.aangevraagd_op::date, d.profiel_id, d.profiel_id, d.traject_id, d.id, null,
           public.activiteit_bij(g.aangevraagd_op::date), 'mijlpaal', 'go aangevraagd',
           'Module ' || m.code || coalesce(' (' || m.pvb || ')', '') || coalesce('. ' || nullif(trim(g.toelichting), ''), ''), true
    from public.go_aanvragen g join public.deelnames d on d.id = g.deelname_id join public.modules m on m.id = g.module_id
    union all
    select dd.afgetekend_op, dd.datum, dd.afgetekend_door, l.profiel_id, 'cwo', null::uuid, l.id, public.activiteit_bij(dd.datum),
           'dagdeel', 'dagdeel afgetekend', dd.leervraag || coalesce('. ' || dd.opmerking_aftekenen, ''), false
    from public.cwo5_dagdelen dd join public.cwo5_logboeken l on l.id = dd.logboek_id
    where dd.afgetekend_op is not null
  )
  select e.op, e.datum, e.door, a.naam, e.persoon, p.naam, e.traject, e.deelname, e.logboek, ac.naam, e.cat, e.soort, e.tekst
  from ev e
  left join public.profielen a on a.id = e.door
  left join public.profielen p on p.id = e.persoon
  left join public.activiteiten ac on ac.id = e.act
  where (e.door <> e.persoon or e.eigen_ok)
    and (p_van is null or e.datum >= p_van)
    and (p_tot is null or e.datum <= p_tot)
    and (p_auteur is null or e.door = p_auteur)
    and (p_persoon is null or e.persoon = p_persoon)
    and (p_traject is null or e.traject = p_traject)
    and (p_activiteit is null or e.act = p_activiteit)
    and (p_soort is null or e.cat = p_soort)
  order by e.datum desc, e.op desc
  limit 500;
end $$;

-- ---------------------------------------------------------------------
-- Rechten op de functies
-- ---------------------------------------------------------------------
revoke execute on function public.geef_pvb_uitslag(uuid, public.pvb_uitslag, text), public.trek_uitslag_in(uuid),
  public.begeleidingsoverzicht(date, date, uuid, uuid, text, uuid, text) from public, anon;
grant execute on function public.geef_pvb_uitslag(uuid, public.pvb_uitslag, text), public.trek_uitslag_in(uuid),
  public.begeleidingsoverzicht(date, date, uuid, uuid, text, uuid, text), public.sluit_module_af(uuid, uuid, text),
  public.rond_b4_af(uuid, text), public.module_status(uuid), public.tijdlijn(uuid, text, uuid, date, date) to authenticated;
