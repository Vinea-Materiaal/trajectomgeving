-- Feedbackronde 4 (21 december 2026, besluiten Tobias na een kritische review van de site).
-- Plan: claude/feedbackronde-4-plan.md (Claude-project Kadersite). In het kort:
--  1. Go aanvragen vervalt; in de plaats de status "klaar" (alle clusters beheerst en bevestigd).
--  2. Na afronding of go ligt de clusterstand vast; een correctie binnen 10 minuten overschrijft de vorige regel
--     op de tijdlijn, en "ongedaan maken" zet ook een eventuele bevestiging terug.
--  3. "Gezakt" en de stappen van het CWO C-logboek zijn terug te draaien.
--  4. Een datum bij elke mijlpaal (go, afronden, akkoord, uitslag, B4, CWO C); standaard vandaag.
--  5. Beheer: personen in één keer opslaan, eigen functie opleider/OiO/beheerder en de laatste beheerder blijven,
--     activiteiten weghalen (beheerder), labels volgen de data van een activiteit.
--  6. HI-traject: een bericht met reacties van anderen kun je niet weghalen (wel bewerken); de laatste zelfscan aanpassen.

-- ---------------------------------------------------------------------
-- Hulpfunctie: datum -> tijdstip. Vandaag (of morgen, vanwege de tijdzone) = nu; eerder = 12:00 die dag.
-- ---------------------------------------------------------------------
create or replace function public.tijdstip(p_datum date)
returns timestamptz language plpgsql stable set search_path = '' as $$
begin
  if p_datum is null or p_datum >= current_date then
    if p_datum > current_date + 1 then raise exception 'De datum ligt in de toekomst'; end if;
    return now();
  end if;
  return (p_datum + time '12:00') at time zone 'Europe/Amsterdam';
end $$;
revoke execute on function public.tijdstip(date) from public, anon;
grant execute on function public.tijdstip(date) to authenticated;

-- ---------------------------------------------------------------------
-- 1. Go aanvragen vervalt. Oude aanvragen blijven zichtbaar (historie), nieuwe kunnen niet meer.
-- ---------------------------------------------------------------------
drop policy if exists go_aanvragen_zelf on public.go_aanvragen;
revoke insert on public.go_aanvragen from authenticated;

-- ---------------------------------------------------------------------
-- 2. Clusterstand: vorige stand bewaren, zodat een correctie of "ongedaan maken" alles terugzet
-- ---------------------------------------------------------------------
alter table public.voortgang add column if not exists vorige jsonb;
comment on column public.voortgang.vorige is 'De clusterstand vóór deze wijziging (incl. bevestiging), voor ongedaan maken binnen 10 minuten.';
drop trigger if exists audit on public.voortgang;
create trigger audit after update or delete on public.voortgang for each row execute function public.audit();

-- Zet de clusterstand terug naar een bewaarde stand (null = er was nog niets)
create or replace function public.herstel_clusterstand(p_deelname uuid, p_cluster uuid, p_vorige jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_vorige is null then
    delete from public.clusterstand where deelname_id = p_deelname and cluster_id = p_cluster;
  else
    update public.clusterstand
       set stand = (p_vorige ->> 'stand')::public.stand,
           gewijzigd_door = (p_vorige ->> 'gewijzigd_door')::uuid,
           gewijzigd_op = (p_vorige ->> 'gewijzigd_op')::timestamptz,
           bevestigd_door = (p_vorige ->> 'bevestigd_door')::uuid,
           bevestigd_op = (p_vorige ->> 'bevestigd_op')::timestamptz,
           bevestigd_toelichting = p_vorige ->> 'bevestigd_toelichting'
     where deelname_id = p_deelname and cluster_id = p_cluster;
  end if;
end $$;
revoke execute on function public.herstel_clusterstand(uuid, uuid, jsonb) from public, anon, authenticated;

-- Ligt de stand van deze clusters vast? (module afgerond of go gegeven)
create or replace function public.stand_ligt_vast(p_deelname uuid, p_clusters uuid[])
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from unnest(p_clusters) c(id)
                 join public.clusters cl on cl.id = c.id
                 join public.mijlpalen mp on mp.module_id = cl.module_id and mp.deelname_id = p_deelname
                 where mp.ingetrokken_op is null);
$$;
revoke execute on function public.stand_ligt_vast(uuid, uuid[]) from public, anon, authenticated;

create or replace function public.zet_stand(p_deelname uuid, p_clusters uuid[], p_stand public.stand,
                                            p_toelichting text default null, p_datum date default current_date)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_d public.deelnames;
  v_beg boolean;
  v_c uuid;
  v_cs public.clusterstand;
  v_had boolean;
  v_w public.voortgang;
  v_tl text := nullif(trim(p_toelichting), '');
begin
  select * into v_d from public.deelnames where id = p_deelname;
  if not found or not public.mag_inzien(v_d.profiel_id, v_d.traject_id) then raise exception 'Onbekend traject'; end if;
  v_beg := public.is_begeleider(p_deelname);
  if v_d.profiel_id <> auth.uid() and not v_beg then
    raise exception 'Alleen de deelnemer of een begeleider zet de stand';
  end if;
  if coalesce(array_length(p_clusters, 1), 0) = 0 then raise exception 'Kies minimaal één cluster'; end if;
  if p_datum > current_date + 1 then raise exception 'De datum ligt in de toekomst'; end if;
  if exists (select 1 from unnest(p_clusters) c(id)
             left join public.clusters cl on cl.id = c.id
             left join public.modules m on m.id = cl.module_id
             where m.id is null or m.traject_id <> v_d.traject_id or m.afsluiting = 'stappen') then
    raise exception 'Dit cluster hoort niet bij dit traject, of de module werkt met stappen';
  end if;
  if public.stand_ligt_vast(p_deelname, p_clusters) then
    raise exception 'Deze module is afgerond of heeft een go: de stand ligt vast. Trek eerst de afronding of go in.';
  end if;

  foreach v_c in array p_clusters loop
    select * into v_cs from public.clusterstand where deelname_id = p_deelname and cluster_id = v_c;
    v_had := found;
    -- Niets te doen: dezelfde stand, en (voor een begeleider) al bevestigd
    if v_cs.stand is not distinct from p_stand and (not v_beg or v_cs.bevestigd_op is not null) then continue; end if;

    -- Was de laatste wijziging van dit cluster van mij, binnen 10 minuten? Dan is dit een correctie.
    v_w := null;
    select * into v_w from public.voortgang where deelname_id = p_deelname and cluster_id = v_c order by op desc limit 1;
    if v_w.id is not null and (v_w.door <> auth.uid() or v_w.op < now() - interval '10 minutes') then v_w := null; end if;

    -- Terug naar de stand van vóór die wijziging: alles terugzetten (ook de bevestiging) en de regel weghalen
    if v_w.id is not null and coalesce(v_w.van, 'nog_niet') = p_stand
       and (not v_beg or v_w.vorige is null or (v_w.vorige ->> 'bevestigd_op') is not null) then
      perform public.herstel_clusterstand(p_deelname, v_c, v_w.vorige);
      delete from public.voortgang where id = v_w.id;
      continue;
    end if;

    if v_beg and v_tl is null and (p_stand = 'beheerst' or v_cs.stand = 'beheerst') then
      raise exception 'Schrijf bij "beheerst" een korte opmerking waarom';
    end if;

    insert into public.clusterstand (deelname_id, cluster_id, stand, gewijzigd_door, gewijzigd_op,
                                     bevestigd_door, bevestigd_op, bevestigd_toelichting)
    values (p_deelname, v_c, p_stand, auth.uid(), now(),
            case when v_beg then auth.uid() end, case when v_beg then now() end, case when v_beg then v_tl end)
    on conflict (deelname_id, cluster_id) do update
      set stand = excluded.stand, gewijzigd_door = excluded.gewijzigd_door, gewijzigd_op = excluded.gewijzigd_op,
          bevestigd_door = excluded.bevestigd_door, bevestigd_op = excluded.bevestigd_op,
          bevestigd_toelichting = excluded.bevestigd_toelichting;

    if v_w.id is not null then
      update public.voortgang
         set naar = p_stand, bevestigd = v_beg, toelichting = v_tl, op = now(),
             datum = p_datum, activiteit_id = case when datum = p_datum then activiteit_id else public.activiteit_bij(p_datum) end
       where id = v_w.id;
    else
      insert into public.voortgang (deelname_id, cluster_id, van, naar, bevestigd, toelichting, datum, door, vorige)
      values (p_deelname, v_c, v_cs.stand, p_stand, v_beg, v_tl, p_datum, auth.uid(),
              case when v_had then to_jsonb(v_cs) end);
    end if;
  end loop;
end $$;

create or replace function public.bevestig_stand(p_deelname uuid, p_clusters uuid[], p_toelichting text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_c uuid; v_s public.clusterstand; v_tl text := nullif(trim(p_toelichting), '');
begin
  if not public.is_begeleider(p_deelname) then raise exception 'Alleen een begeleider bevestigt'; end if;
  if public.stand_ligt_vast(p_deelname, p_clusters) then
    raise exception 'Deze module is afgerond of heeft een go: de stand ligt vast';
  end if;
  foreach v_c in array p_clusters loop
    select * into v_s from public.clusterstand where deelname_id = p_deelname and cluster_id = v_c;
    if not found or v_s.bevestigd_op is not null then continue; end if;
    if v_s.stand = 'beheerst' and v_tl is null then raise exception 'Schrijf bij "beheerst" een korte opmerking waarom'; end if;
    update public.clusterstand
       set bevestigd_door = auth.uid(), bevestigd_op = now(), bevestigd_toelichting = v_tl
     where deelname_id = p_deelname and cluster_id = v_c;
    insert into public.voortgang (deelname_id, cluster_id, van, naar, bevestigd, toelichting, door, vorige)
    values (p_deelname, v_c, v_s.stand, v_s.stand, true, v_tl, auth.uid(), to_jsonb(v_s));
  end loop;
end $$;

-- Ongedaan maken (binnen 10 minuten, alleen je eigen laatste wijziging per cluster)
create or replace function public.zet_stand_terug(p_deelname uuid, p_clusters uuid[])
returns void language plpgsql security definer set search_path = '' as $$
declare v_c uuid; v_w public.voortgang;
begin
  foreach v_c in array p_clusters loop
    v_w := null;
    select * into v_w from public.voortgang where deelname_id = p_deelname and cluster_id = v_c order by op desc limit 1;
    if v_w.id is null or v_w.door <> auth.uid() or v_w.op < now() - interval '10 minutes' then
      raise exception 'Ongedaan maken kan alleen met je eigen laatste wijziging, binnen 10 minuten';
    end if;
    perform public.herstel_clusterstand(p_deelname, v_c, v_w.vorige);
    delete from public.voortgang where id = v_w.id;
  end loop;
end $$;
revoke execute on function public.zet_stand_terug(uuid, uuid[]) from public, anon;
grant execute on function public.zet_stand_terug(uuid, uuid[]) to authenticated;

-- ---------------------------------------------------------------------
-- 3. Modulestatus: "klaar", geen go-aanvraag meer, gezakte PvB terug te draaien
-- ---------------------------------------------------------------------
drop function if exists public.module_status(uuid);
create function public.module_status(p_deelname uuid default null)
returns table (deelname_id uuid, module_id uuid, code text, status text, beheerst int, bezig int, totaal int,
               procent int, mijlpaal_id uuid, mijlpaal_soort text, afgerond_op timestamptz, afgerond_door text,
               niet_bevestigd int, acties text[], gezakt_id uuid, gezakt_op timestamptz)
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
           gz.id as gezakt_id, gz.uitslag_op as gezakt_op
    from d
    join public.modules m on m.traject_id = d.traject_id
    left join public.mijlpalen mp on mp.deelname_id = d.id and mp.module_id = m.id and mp.ingetrokken_op is null
    left join public.b4_traject b on b.deelname_id = d.id and m.afsluiting = 'stappen'
    -- De laatste gezakte PvB, zolang er nog geen nieuwe go is (terug te draaien door een opleider)
    left join lateral (select g.id, g.uitslag_op from public.mijlpalen g
                       where g.deelname_id = d.id and g.module_id = m.id and g.uitslag = 'gezakt'
                       order by g.uitslag_op desc limit 1) gz on mp.id is null
  )
  select x.deelname_id, x.module_id, x.code,
         case when x.mijlpaal_id is not null and x.pvb_open then 'pvb_open'
              when x.mijlpaal_id is not null then 'afgerond'
              when x.afsluiting = 'stappen' then
                case when not x.vrijgegeven then 'niet_vrijgegeven' when x.stappen = 4 then 'klaar' else 'bezig' end
              when x.n_cl > 0 and x.n_bev = x.n_cl and not (x.traject_id = 'trainer' and x.code = 'A') then 'klaar'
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
           case when x.mijlpaal_id is null and x.gezakt_id is not null and public.is_opleider() then 'gezakt_terug' end,
           case when x.mijlpaal_id is not null and x.uitslag is null and (public.is_opleider() or x.afgerond_door_id = auth.uid()) then 'intrekken' end,
           case when x.afsluiting = 'stappen' and not x.vrijgegeven and public.is_opleider() then 'vrijgeven' end,
           case when x.afsluiting = 'stappen' and x.vrijgegeven and x.stappen = 0 and public.is_opleider() then 'vrijgave_intrekken' end,
           case when x.afsluiting = 'stappen' and x.vrijgegeven and x.stappen < 4 and public.is_opleider() then 'stap_aftekenen' end,
           case when x.afsluiting = 'stappen' and x.stappen > 0 and x.mijlpaal_id is null and public.is_opleider() then 'stap_terug' end,
           case when x.afsluiting = 'stappen' and x.stappen = 4 and x.mijlpaal_id is null and public.is_opleider() then 'b4_afronden' end,
           case when x.mijlpaal_id is null and x.afsluiting <> 'stappen' and x.beg and x.n_nb > 0 then 'bevestigen' end
         ], null),
         x.gezakt_id, x.gezakt_op
  from basis x
  order by x.deelname_id, x.volgorde;
$$;
revoke execute on function public.module_status(uuid) from public, anon;
grant execute on function public.module_status(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 4. Mijlpalen met een datum
-- ---------------------------------------------------------------------
drop function if exists public.sluit_module_af(uuid, uuid, text);
create function public.sluit_module_af(p_deelname uuid, p_module uuid, p_toelichting text default null, p_datum date default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_mod public.modules; v_d public.deelnames; v_id uuid; v_c record; v_tl text := nullif(trim(p_toelichting), '');
        v_op timestamptz := public.tijdstip(p_datum); v_dag date := coalesce(p_datum, current_date);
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
      select c.id, cs.stand, to_jsonb(cs) as rij from public.clusters c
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
      insert into public.voortgang (deelname_id, cluster_id, van, naar, bevestigd, toelichting, datum, door, vorige)
      values (p_deelname, v_c.id, v_c.stand, 'beheerst', true, v_tl, v_dag, auth.uid(),
              case when v_c.stand is not null then v_c.rij end);
    end loop;
  end if;

  insert into public.mijlpalen (deelname_id, module_id, soort, toelichting, door, op)
  values (p_deelname, p_module, case when v_mod.afsluiting = 'go' then 'go' else 'afgerond' end::public.mijlpaal_soort,
          v_tl, auth.uid(), v_op)
  returning id into v_id;

  update public.go_aanvragen set status = 'afgehandeld', afgehandeld_door = auth.uid()
   where deelname_id = p_deelname and module_id = p_module and status <> 'afgehandeld';
  return v_id;
end $$;

drop function if exists public.geef_pvb_uitslag(uuid, public.pvb_uitslag, text);
create function public.geef_pvb_uitslag(p_mijlpaal uuid, p_uitslag public.pvb_uitslag, p_toelichting text default null, p_datum date default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_mp public.mijlpalen; v_tl text := nullif(trim(p_toelichting), ''); v_op timestamptz := public.tijdstip(p_datum);
begin
  if not public.is_opleider() then raise exception 'De uitslag van een PvB zet alleen een opleider of OiO'; end if;
  select * into v_mp from public.mijlpalen where id = p_mijlpaal;
  if not found or v_mp.ingetrokken_op is not null then raise exception 'Deze go bestaat niet (meer)'; end if;
  if v_mp.soort <> 'go' then raise exception 'Een uitslag hoort bij een go'; end if;
  if v_mp.uitslag is not null then raise exception 'De uitslag is al gezet'; end if;
  if p_uitslag = 'gezakt' and v_tl is null then raise exception 'Schrijf kort waarom de PvB niet is gehaald'; end if;
  if v_op < v_mp.op then raise exception 'De uitslag ligt vóór de go'; end if;

  update public.mijlpalen
     set uitslag = p_uitslag, uitslag_toelichting = v_tl, uitslag_door = auth.uid(), uitslag_op = v_op,
         ingetrokken_door = case when p_uitslag = 'gezakt' then auth.uid() end,
         ingetrokken_op   = case when p_uitslag = 'gezakt' then v_op end
   where id = p_mijlpaal;
end $$;

-- Een uitslag terugdraaien: geslaagd -> de PvB staat weer open; gezakt -> de go staat weer open
create or replace function public.trek_uitslag_in(p_mijlpaal uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_mp public.mijlpalen;
begin
  if not public.is_opleider() then raise exception 'Alleen een opleider of OiO draait een uitslag terug'; end if;
  select * into v_mp from public.mijlpalen where id = p_mijlpaal;
  if not found or v_mp.uitslag is null then raise exception 'Er is geen uitslag om terug te draaien'; end if;
  if v_mp.uitslag = 'geslaagd' then
    if v_mp.ingetrokken_op is not null then raise exception 'Deze go is ingetrokken'; end if;
  else
    if exists (select 1 from public.mijlpalen where deelname_id = v_mp.deelname_id and module_id = v_mp.module_id
               and ingetrokken_op is null) then
      raise exception 'Er is al een nieuwe go of afronding op deze module';
    end if;
    if exists (select 1 from public.mijlpalen where deelname_id = v_mp.deelname_id and module_id = v_mp.module_id
               and uitslag = 'gezakt' and uitslag_op > v_mp.uitslag_op) then
      raise exception 'Alleen de laatste uitslag kun je terugdraaien';
    end if;
  end if;
  update public.mijlpalen
     set uitslag = null, uitslag_toelichting = null, uitslag_door = null, uitslag_op = null,
         ingetrokken_door = null, ingetrokken_op = null, ingetrokken_toelichting = null
   where id = p_mijlpaal;
end $$;

drop function if exists public.rond_b4_af(uuid, text);
create function public.rond_b4_af(p_deelname uuid, p_toelichting text default null, p_datum date default null)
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
  insert into public.mijlpalen (deelname_id, module_id, soort, toelichting, door, op)
  values (p_deelname, v_module, 'go', nullif(trim(p_toelichting), ''), auth.uid(), public.tijdstip(p_datum))
  returning id into v_id;
  return v_id;
end $$;

drop function if exists public.geef_b4_vrij(uuid);
create function public.geef_b4_vrij(p_deelname uuid, p_datum date default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_opleider() then raise exception 'Module E geeft alleen een opleider of OiO vrij'; end if;
  if not exists (select 1 from public.deelnames where id = p_deelname and traject_id = 'kader') then
    raise exception 'Module E hoort bij het kadertraject';
  end if;
  insert into public.b4_traject (deelname_id, vrijgegeven_door, vrijgegeven_op) values (p_deelname, auth.uid(), public.tijdstip(p_datum));
exception when unique_violation then
  raise exception 'Module E is al vrijgegeven';
end $$;

drop function if exists public.teken_b4_stap(uuid, integer);
create function public.teken_b4_stap(p_deelname uuid, p_stap integer, p_datum date default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_opleider() then raise exception 'Stappen tekent alleen een opleider of OiO af'; end if;
  if not exists (select 1 from public.b4_traject where deelname_id = p_deelname) then
    raise exception 'Module E is nog niet vrijgegeven';
  end if;
  if p_stap > 1 and not exists (select 1 from public.b4_stappen where deelname_id = p_deelname and stap = p_stap - 1) then
    raise exception 'De stappen gaan in vaste volgorde';
  end if;
  insert into public.b4_stappen (deelname_id, stap, afgetekend_door, afgetekend_op) values (p_deelname, p_stap, auth.uid(), public.tijdstip(p_datum));
end $$;

-- ---------------------------------------------------------------------
-- 5. CWO C-logboek: datum bij elke stap, en de laatste stap terugdraaien
-- ---------------------------------------------------------------------
drop function if exists public.cwo5_stap(uuid, text, uuid);
create function public.cwo5_stap(p_logboek uuid, p_stap text, p_opleider uuid default null, p_datum date default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_l public.cwo5_logboeken; v_d uuid; v_a uuid; v_op timestamptz := public.tijdstip(p_datum);
begin
  if not public.is_opleider() then raise exception 'Deze stap zet alleen een opleider of OiO'; end if;
  select * into v_l from public.cwo5_logboeken where id = p_logboek;
  if not found then raise exception 'Onbekend logboek'; end if;

  if p_stap = 'intern' then
    if (select count(*) from public.cwo5_dagdelen where logboek_id = p_logboek and afgetekend_op is not null) < 12 then
      raise exception 'Eerst twaalf afgetekende dagdelen (36 uur)';
    end if;
    if p_opleider is not null then
      if not exists (select 1 from public.rollen where profiel_id = p_opleider and rol in ('opleider', 'oio')) then
        raise exception 'Kies een opleider of OiO als verantwoordelijk opleider';
      end if;
      update public.cwo5_logboeken set opleider_id = p_opleider where id = p_logboek;
    elsif v_l.opleider_id is null then
      raise exception 'Kies eerst de verantwoordelijk opleider';
    end if;
    update public.cwo5_logboeken set intern_akkoord_door = auth.uid(), intern_akkoord_op = v_op
     where id = p_logboek and intern_akkoord_op is null;
  elsif p_stap = 'verstuurd' then
    if not exists (select 1 from public.cwo5_extern where logboek_id = p_logboek and uitkomst = 'boven_niveau') then
      raise exception 'Eerst een afgetekende externe training';
    end if;
    update public.cwo5_logboeken set verstuurd_door = auth.uid(), verstuurd_op = v_op
     where id = p_logboek and verstuurd_op is null;
  elsif p_stap = 'diploma' then
    if v_l.verstuurd_op is null then raise exception 'Eerst het logboek naar het CWO versturen'; end if;
    update public.cwo5_logboeken set diploma_door = auth.uid(), diploma_op = v_op
     where id = p_logboek and diploma_op is null;
    select d.id, m.id into v_d, v_a from public.deelnames d
      join public.modules m on m.traject_id = d.traject_id and m.code = 'A'
     where d.profiel_id = v_l.profiel_id and d.traject_id = 'trainer';
    if v_d is not null and not exists (select 1 from public.mijlpalen where deelname_id = v_d and module_id = v_a and ingetrokken_op is null) then
      insert into public.mijlpalen (deelname_id, module_id, soort, toelichting, door, op)
      values (v_d, v_a, 'afgerond', 'CWO C-diploma geregistreerd.', auth.uid(), v_op);
    end if;
  else
    raise exception 'Onbekende stap';
  end if;
end $$;

drop function if exists public.registreer_extern(uuid, text, text, public.extern_uitkomst, text);
create function public.registreer_extern(p_logboek uuid, p_data text, p_trainers text, p_uitkomst public.extern_uitkomst,
                                         p_terugkoppeling text default null, p_datum date default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not public.is_opleider() then raise exception 'De externe training registreert alleen een opleider of OiO'; end if;
  if not exists (select 1 from public.cwo5_logboeken where id = p_logboek and intern_akkoord_op is not null) then
    raise exception 'Eerst akkoord op de 36 uur intern';
  end if;
  if (select count(*) from regexp_split_to_table(trim(p_trainers), '\s*[,;\n]\s*') t where t <> '') < 2 then
    raise exception 'Vul minimaal twee externe trainers in';
  end if;
  insert into public.cwo5_extern (logboek_id, data, trainers, uitkomst, terugkoppeling, geregistreerd_door, geregistreerd_op)
  values (p_logboek, trim(p_data), trim(p_trainers), p_uitkomst, nullif(trim(p_terugkoppeling), ''), auth.uid(), public.tijdstip(p_datum))
  returning id into v_id;
  return v_id;
end $$;

-- De laatste stap terugdraaien: diploma -> verstuurd -> externe training -> akkoord 36 uur intern
create or replace function public.cwo5_stap_terug(p_logboek uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare v_l public.cwo5_logboeken; v_x uuid;
begin
  if not public.is_opleider() then raise exception 'Alleen een opleider of OiO draait een stap terug'; end if;
  select * into v_l from public.cwo5_logboeken where id = p_logboek;
  if not found then raise exception 'Onbekend logboek'; end if;

  if v_l.diploma_op is not null then
    update public.cwo5_logboeken set diploma_op = null, diploma_door = null where id = p_logboek;
    -- Module A van het trainerstraject was daarmee afgerond: die afronding vervalt ook
    update public.mijlpalen mp set ingetrokken_door = auth.uid(), ingetrokken_op = now()
      from public.deelnames d, public.modules m
     where mp.deelname_id = d.id and mp.module_id = m.id and d.profiel_id = v_l.profiel_id
       and d.traject_id = 'trainer' and m.code = 'A' and mp.ingetrokken_op is null;
    return 'diploma';
  elsif v_l.verstuurd_op is not null then
    update public.cwo5_logboeken set verstuurd_op = null, verstuurd_door = null where id = p_logboek;
    return 'verstuurd';
  end if;
  select id into v_x from public.cwo5_extern where logboek_id = p_logboek order by geregistreerd_op desc limit 1;
  if v_x is not null then
    delete from public.cwo5_extern where id = v_x;
    return 'extern';
  elsif v_l.intern_akkoord_op is not null then
    update public.cwo5_logboeken set intern_akkoord_op = null, intern_akkoord_door = null where id = p_logboek;
    return 'intern';
  end if;
  raise exception 'Er is geen stap om terug te draaien';
end $$;

revoke execute on function public.sluit_module_af(uuid, uuid, text, date), public.geef_pvb_uitslag(uuid, public.pvb_uitslag, text, date),
  public.rond_b4_af(uuid, text, date), public.geef_b4_vrij(uuid, date), public.teken_b4_stap(uuid, integer, date),
  public.cwo5_stap(uuid, text, uuid, date), public.registreer_extern(uuid, text, text, public.extern_uitkomst, text, date),
  public.cwo5_stap_terug(uuid) from public, anon;
grant execute on function public.sluit_module_af(uuid, uuid, text, date), public.geef_pvb_uitslag(uuid, public.pvb_uitslag, text, date),
  public.rond_b4_af(uuid, text, date), public.geef_b4_vrij(uuid, date), public.teken_b4_stap(uuid, integer, date),
  public.cwo5_stap(uuid, text, uuid, date), public.registreer_extern(uuid, text, text, public.extern_uitkomst, text, date),
  public.cwo5_stap_terug(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 6. Beheer: functies bewaken, een persoon in één keer opslaan
-- ---------------------------------------------------------------------
create or replace function public.bewaak_rollen()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- Alleen bij acties van een gebruiker; beheer via de database (migraties, service role) blijft mogelijk
  if auth.uid() is null then return old; end if;
  if old.profiel_id = auth.uid() and old.rol in ('opleider', 'oio', 'beheerder') then
    raise exception 'Je eigen functie % kun je niet weghalen. Vraag het een andere beheerder.', case old.rol when 'oio' then 'OiO' else old.rol::text end;
  end if;
  if old.rol = 'beheerder' and not exists (select 1 from public.rollen where rol = 'beheerder' and profiel_id <> old.profiel_id) then
    raise exception 'Er moet minimaal één beheerder blijven';
  end if;
  return old;
end $$;
drop trigger if exists bewaak on public.rollen;
create trigger bewaak before delete or update on public.rollen for each row execute function public.bewaak_rollen();

-- Naam, functies en actief in één keer: lukt een deel niet, dan wordt niets opgeslagen.
-- Een opleider of OiO geeft en haalt alleen kaderlid, HI, TiO en trainer; de rest alleen een beheerder.
create or replace function public.bewaar_persoon(p_profiel uuid, p_naam text, p_functies text[], p_actief boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare v_al text[]; v_f text; v_mag text[];
begin
  if not public.mag_accounts_beheren() then raise exception 'Alleen opleiders, OiO''s en beheerders'; end if;
  if nullif(trim(p_naam), '') is null then raise exception 'Vul een naam in'; end if;
  if not exists (select 1 from public.profielen where id = p_profiel) then raise exception 'Onbekend account'; end if;
  v_mag := case when public.is_beheerder() then array['kaderlid', 'tio', 'hi', 'trainer', 'opleider', 'oio', 'beheerder']
                else array['kaderlid', 'tio', 'hi', 'trainer'] end;
  select coalesce(array_agg(rol::text), '{}') into v_al from public.rollen where profiel_id = p_profiel;
  p_functies := coalesce(p_functies, '{}');

  update public.profielen set naam = trim(p_naam) where id = p_profiel and naam is distinct from trim(p_naam);

  foreach v_f in array p_functies loop
    if v_f = any (v_al) then continue; end if;
    if not v_f = any (v_mag) then raise exception 'De functie % geeft alleen een beheerder', v_f; end if;
    insert into public.rollen (profiel_id, rol) values (p_profiel, v_f::public.rol);
  end loop;
  foreach v_f in array v_al loop
    if v_f = any (p_functies) then continue; end if;
    if not v_f = any (v_mag) then raise exception 'De functie % haalt alleen een beheerder weg', v_f; end if;
    delete from public.rollen where profiel_id = p_profiel and rol = v_f::public.rol;
  end loop;

  update public.profielen set actief = p_actief, actief_gewijzigd_door = auth.uid(), actief_gewijzigd_op = now()
   where id = p_profiel and actief is distinct from p_actief;
end $$;
revoke execute on function public.bewaar_persoon(uuid, text, text[], boolean) from public, anon;
grant execute on function public.bewaar_persoon(uuid, text, text[], boolean) to authenticated;

-- ---------------------------------------------------------------------
-- 7. Activiteiten: opleiders en beheerders plannen, alleen een beheerder haalt weg.
--    Labels volgen de data: verschuift een activiteit, dan krijgen registraties het label dat bij hun datum hoort.
-- ---------------------------------------------------------------------
drop policy if exists activiteiten_plannen on public.activiteiten;
create policy activiteiten_toevoegen on public.activiteiten for insert to authenticated
  with check (public.is_opleider() or public.is_beheerder());
create policy activiteiten_wijzigen on public.activiteiten for update to authenticated
  using (public.is_opleider() or public.is_beheerder()) with check (public.is_opleider() or public.is_beheerder());
create policy activiteiten_weghalen on public.activiteiten for delete to authenticated using (public.is_beheerder());

alter table public.registraties drop constraint registraties_activiteit_id_fkey,
  add constraint registraties_activiteit_id_fkey foreign key (activiteit_id) references public.activiteiten (id) on delete set null;
alter table public.voortgang drop constraint voortgang_activiteit_id_fkey,
  add constraint voortgang_activiteit_id_fkey foreign key (activiteit_id) references public.activiteiten (id) on delete set null;

create or replace function public.volg_activiteit()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.start = old.start and new.eind = old.eind then return new; end if;
  update public.registraties set activiteit_id = public.activiteit_bij(datum)
   where (activiteit_id = new.id and datum not between new.start and new.eind)
      or (activiteit_id is null and datum between new.start and new.eind);
  update public.voortgang set activiteit_id = public.activiteit_bij(datum)
   where (activiteit_id = new.id and datum not between new.start and new.eind)
      or (activiteit_id is null and datum between new.start and new.eind);
  return new;
end $$;
drop trigger if exists volg_activiteit on public.activiteiten;
create trigger volg_activiteit after update on public.activiteiten for each row execute function public.volg_activiteit();

-- Hoeveel registraties hangen aan een activiteit, en hoeveel krijgen een ander label bij nieuwe data?
create or replace function public.activiteit_gebruik(p_activiteit uuid, p_start date default null, p_eind date default null)
returns table (gelabeld int, anders int) language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if not (public.is_opleider() or public.is_beheerder()) then raise exception 'Alleen opleiders en beheerders'; end if;
  return query
  with alles as (
    select datum, activiteit_id from public.registraties
    union all select datum, activiteit_id from public.voortgang
  )
  select (select count(*) from alles where activiteit_id = p_activiteit)::int,
         (select count(*) from alles
           where p_start is not null and p_eind is not null
             and ((activiteit_id = p_activiteit and datum not between p_start and p_eind)
               or (activiteit_id is null and datum between p_start and p_eind)))::int;
end $$;
revoke execute on function public.activiteit_gebruik(uuid, date, date) from public, anon;
grant execute on function public.activiteit_gebruik(uuid, date, date) to authenticated;

-- ---------------------------------------------------------------------
-- 8. HI-traject: geen bericht weghalen waar anderen op reageerden (wel bewerken); laatste zelfscan aanpassen
-- ---------------------------------------------------------------------
create or replace function public.bewaak_reacties()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and not public.is_beheerder()
     and exists (select 1 from public.registraties r where r.reactie_op = old.id and r.auteur_id <> old.auteur_id) then
    raise exception 'Hier staan reacties van anderen onder. Weghalen kan daarom niet; je kunt het wel bewerken.';
  end if;
  return old;
end $$;
drop trigger if exists bewaak_reacties on public.registraties;
create trigger bewaak_reacties before delete on public.registraties for each row execute function public.bewaak_reacties();

drop function if exists public.bewaar_zelfscan(uuid, jsonb, text, date);
create function public.bewaar_zelfscan(p_deelname uuid, p_modules jsonb, p_eerste_stap text default null,
                                       p_datum date default current_date, p_scan uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_m jsonb; v_focus int := 0;
begin
  if not exists (select 1 from public.deelnames where id = p_deelname and traject_id = 'hi' and profiel_id = auth.uid()) then
    raise exception 'Alleen de HI zelf vult de zelfscan in';
  end if;
  if p_datum > current_date + 1 then raise exception 'De datum ligt in de toekomst'; end if;
  if jsonb_typeof(p_modules) <> 'array' or jsonb_array_length(p_modules) = 0 then raise exception 'Vul minimaal één module in'; end if;
  select count(*) into v_focus from jsonb_array_elements(p_modules) x where coalesce((x ->> 'focus')::boolean, false);
  if v_focus > 2 then raise exception 'Kies één of twee modules als focus'; end if;

  if p_scan is not null then
    -- Alleen de laatste scan is aan te passen; eerdere blijven zoals ze zijn (dan klopt de groei)
    if p_scan is distinct from (select id from public.hi_scans where deelname_id = p_deelname order by datum desc, op desc limit 1) then
      raise exception 'Alleen je laatste zelfscan kun je aanpassen';
    end if;
    if exists (select 1 from public.hi_scans where deelname_id = p_deelname and id <> p_scan and datum > p_datum) then
      raise exception 'De datum ligt vóór een eerdere zelfscan';
    end if;
    update public.hi_scans set datum = p_datum, eerste_stap = nullif(trim(p_eerste_stap), '') where id = p_scan;
    delete from public.hi_scan_modules where scan_id = p_scan;
    v_id := p_scan;
  else
    insert into public.hi_scans (deelname_id, datum, eerste_stap) values (p_deelname, p_datum, nullif(trim(p_eerste_stap), ''))
    returning id into v_id;
  end if;
  for v_m in select * from jsonb_array_elements(p_modules) loop
    if not exists (select 1 from public.modules where id = (v_m ->> 'module')::uuid and traject_id = 'hi') then
      raise exception 'Deze module hoort niet bij het HI-traject';
    end if;
    insert into public.hi_scan_modules (scan_id, module_id, niveau, focus)
    values (v_id, (v_m ->> 'module')::uuid, (v_m ->> 'niveau')::public.hi_niveau, coalesce((v_m ->> 'focus')::boolean, false));
  end loop;
  return v_id;
end $$;
revoke execute on function public.bewaar_zelfscan(uuid, jsonb, text, date, uuid) from public, anon;
grant execute on function public.bewaar_zelfscan(uuid, jsonb, text, date, uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 8b. Intrekken met een (optionele) reden
-- ---------------------------------------------------------------------
alter table public.mijlpalen add column if not exists ingetrokken_toelichting text check (length(ingetrokken_toelichting) <= 2000);
drop function if exists public.trek_mijlpaal_in(uuid);
create function public.trek_mijlpaal_in(p_mijlpaal uuid, p_toelichting text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_opleider()
     and not exists (select 1 from public.mijlpalen where id = p_mijlpaal and door = auth.uid()) then
    raise exception 'Alleen een opleider, of wie de afronding gaf, trekt een mijlpaal in';
  end if;
  update public.mijlpalen set ingetrokken_door = auth.uid(), ingetrokken_op = now(),
                              ingetrokken_toelichting = nullif(trim(p_toelichting), '')
   where id = p_mijlpaal and ingetrokken_op is null;
  if not found then raise exception 'Deze mijlpaal is al ingetrokken'; end if;
end $$;
revoke execute on function public.trek_mijlpaal_in(uuid, text) from public, anon;
grant execute on function public.trek_mijlpaal_in(uuid, text) to authenticated;

-- ---------------------------------------------------------------------
-- 9. Tijdlijn: bij gezakt geen verwijzing meer naar een go-aanvraag
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.tijdlijn(p_deelname uuid, p_soort text DEFAULT NULL::text, p_activiteit uuid DEFAULT NULL::uuid, p_van date DEFAULT NULL::date, p_tot date DEFAULT NULL::date)
 RETURNS TABLE(op timestamp with time zone, datum date, soort text, label text, wie text, tekst text, mijlpaal boolean, bewerkt boolean, later boolean, niet_bevestigd boolean, registratie_id uuid, eigen boolean, activiteit_id uuid, activiteit text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
                     || ' De go is vervallen.' end,
           mp.uitslag = 'geslaagd', false, null, public.activiteit_bij(mp.uitslag_op::date), false
    from public.mijlpalen mp join d on d.id = mp.deelname_id join public.modules mo on mo.id = mp.module_id
    where mp.uitslag is not null
    union all
    select mp.ingetrokken_op, mp.ingetrokken_op::date, 'ingetrokken', null, mp.ingetrokken_door,
           case when mp.soort = 'go' then 'Go op module ' || mo.code else 'Afronding van module ' || mo.code end || ' ingetrokken.'
           || coalesce(' ' || nullif(trim(mp.ingetrokken_toelichting), ''), ''),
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
$function$;
