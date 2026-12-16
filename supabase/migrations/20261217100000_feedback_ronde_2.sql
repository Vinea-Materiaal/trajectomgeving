-- Feedbackronde 2 (besluiten Tobias 16 december 2026)
-- 1. De go op C en D hoort bij het afronden (PvB). Een go-gesprek aanvragen kan pas als alle clusters
--    van de module op "beheerst" staan en door een begeleider bevestigd zijn. Een opleider kan de go
--    nog steeds direct geven. Tekst op de tijdlijn: "Module C afgerond met go voor PvB 4.4."
-- 2. CWO C: de verantwoordelijk opleider hoeft pas bij de afronding. Bij het akkoord op de 36 uur intern
--    (de stap vóór de externe training) moet hij bekend zijn; de opleider kiest hem dan.

-- ---------------------------------------------------------------------
-- 1. Go-gesprek pas als alles beheerst en bevestigd is
-- ---------------------------------------------------------------------
create or replace function public.check_go_aanvraag()
returns trigger language plpgsql set search_path = '' as $$
begin
  if not exists (select 1 from public.modules where id = new.module_id and afsluiting = 'go') then
    raise exception 'Een go-gesprek vraag je alleen aan voor een module met een go';
  end if;
  if exists (select 1 from public.mijlpalen where deelname_id = new.deelname_id and module_id = new.module_id and ingetrokken_op is null) then
    raise exception 'Op deze module is de go al gegeven';
  end if;
  if exists (select 1 from public.clusters c
             left join public.clusterstand cs on cs.cluster_id = c.id and cs.deelname_id = new.deelname_id
             where c.module_id = new.module_id
               and (cs.stand is distinct from 'beheerst' or cs.bevestigd_op is null)) then
    raise exception 'Een go-gesprek vraag je aan als alle clusters van deze module op "beheerst" staan en bevestigd zijn';
  end if;
  return new;
end $$;

create or replace function public.module_status(p_deelname uuid default null)
returns table (deelname_id uuid, module_id uuid, code text, status text, beheerst int, bezig int, totaal int,
               procent int, mijlpaal_id uuid, mijlpaal_soort text, afgerond_op timestamptz, afgerond_door text,
               niet_bevestigd int, acties text[])
language sql stable security definer set search_path = '' as $$
  with d as (
    select dn.*, dn.profiel_id = auth.uid() as zelf, public.is_begeleider(dn.id) as beg
    from public.deelnames dn
    where (p_deelname is null or dn.id = p_deelname) and public.mag_inzien(dn.profiel_id, dn.traject_id)
  ),
  basis as (
    select d.id as deelname_id, d.traject_id, d.zelf, d.beg, m.id as module_id, m.code, m.afsluiting, m.volgorde,
           mp.id as mijlpaal_id, mp.soort::text as mijlpaal_soort, mp.op as afgerond_op, mp.door as afgerond_door_id,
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
         case when x.mijlpaal_id is not null then 'afgerond'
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
         (select naam from public.profielen p where p.id = x.afgerond_door_id),
         x.n_nb,
         array_remove(array[
           case when x.mijlpaal_id is null and x.afsluiting = 'coach' and x.beg then 'afronden' end,
           case when x.mijlpaal_id is null and x.afsluiting = 'go' and public.is_opleider() then 'go_geven' end,
           case when x.mijlpaal_id is null and x.afsluiting = 'akkoord' and public.is_opleider()
                     and not (x.traject_id = 'trainer' and x.code = 'A') then 'akkoord' end,
           case when x.mijlpaal_id is not null and (public.is_opleider() or x.afgerond_door_id = auth.uid()) then 'intrekken' end,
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
           case when mo.afsluiting = 'stappen' then 'Module E (Beoordelaar 4) afgerond. PvB 4.7 kan worden aangevraagd.'
                when mo.afsluiting = 'akkoord' and mo.code = 'A' then 'CWO C-diploma geregistreerd (module A).'
                when mo.afsluiting = 'akkoord' and mo.pvb is not null then 'Akkoord ' || mo.pvb || ' (module ' || mo.code || ').'
                when mp.soort = 'go' then 'Module ' || mo.code || ' afgerond met go' || coalesce(' voor ' || mo.pvb, '') || '.'
                else 'Module ' || mo.code || ' afgerond.' end
           || coalesce(' ' || nullif(trim(mp.toelichting), ''), ''),
           true, false, null, public.activiteit_bij(mp.op::date), false
    from public.mijlpalen mp join d on d.id = mp.deelname_id join public.modules mo on mo.id = mp.module_id
    union all
    select mp.ingetrokken_op, mp.ingetrokken_op::date, 'ingetrokken', null, mp.ingetrokken_door,
           case when mp.soort = 'go' then 'Go op module ' || mo.code else 'Afronding van module ' || mo.code end || ' ingetrokken.',
           false, false, null, public.activiteit_bij(mp.ingetrokken_op::date), false
    from public.mijlpalen mp join d on d.id = mp.deelname_id join public.modules mo on mo.id = mp.module_id
    where mp.ingetrokken_op is not null
    union all
    select g.aangevraagd_op, g.aangevraagd_op::date, 'go-aanvraag', null, d.profiel_id,
           'Go-gesprek aangevraagd voor module ' || mo.code || '.' || coalesce(' ' || nullif(trim(g.toelichting), ''), ''),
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
         or (p_soort = 'mijlpaal' and r.soort in ('mijlpaal', 'ingetrokken', 'go-aanvraag', 'b4')))
    and (p_activiteit is null or r.activiteit_id = p_activiteit)
    and (p_van is null or r.datum >= p_van)
    and (p_tot is null or r.datum <= p_tot)
  order by r.datum desc, r.op desc;
$$;

-- ---------------------------------------------------------------------
-- 2. CWO C: verantwoordelijk opleider bij het akkoord op de 36 uur intern
-- ---------------------------------------------------------------------
drop function public.cwo5_stap(uuid, text);
create function public.cwo5_stap(p_logboek uuid, p_stap text, p_opleider uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_l public.cwo5_logboeken; v_d uuid; v_a uuid;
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
    update public.cwo5_logboeken set intern_akkoord_door = auth.uid(), intern_akkoord_op = now()
     where id = p_logboek and intern_akkoord_op is null;
  elsif p_stap = 'verstuurd' then
    if not exists (select 1 from public.cwo5_extern where logboek_id = p_logboek and uitkomst = 'boven_niveau') then
      raise exception 'Eerst een afgetekende externe training';
    end if;
    update public.cwo5_logboeken set verstuurd_door = auth.uid(), verstuurd_op = now()
     where id = p_logboek and verstuurd_op is null;
  elsif p_stap = 'diploma' then
    if v_l.verstuurd_op is null then raise exception 'Eerst het logboek naar het CWO versturen'; end if;
    update public.cwo5_logboeken set diploma_door = auth.uid(), diploma_op = now()
     where id = p_logboek and diploma_op is null;
    select d.id, m.id into v_d, v_a from public.deelnames d
      join public.modules m on m.traject_id = d.traject_id and m.code = 'A'
     where d.profiel_id = v_l.profiel_id and d.traject_id = 'trainer';
    if v_d is not null and not exists (select 1 from public.mijlpalen where deelname_id = v_d and module_id = v_a and ingetrokken_op is null) then
      insert into public.mijlpalen (deelname_id, module_id, soort, toelichting, door)
      values (v_d, v_a, 'afgerond', 'CWO C-diploma geregistreerd.', auth.uid());
    end if;
  else
    raise exception 'Onbekende stap';
  end if;
end $$;

revoke execute on function public.cwo5_stap(uuid, text, uuid) from public, anon;
grant execute on function public.cwo5_stap(uuid, text, uuid), public.module_status(uuid), public.tijdlijn(uuid, text, uuid, date, date) to authenticated;
revoke execute on function public.check_go_aanvraag() from public, anon, authenticated;
