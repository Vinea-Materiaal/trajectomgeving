-- Aanvullingen voor fase 1 (kadertraject), besluiten Tobias 16 december 2026.
-- 1. Functie per week: zeilcoach of schipper (staat in het rooster, kan per week verschillen).
-- 2. Rooster inladen: de kolom functie mag ook zeilcoach/zc of schipper/sc zijn.
-- 3. Tijdlijn: afgeleid uit wat er al is (geen eigen tabel), als functie met rechtencontrole.
-- 4. Go-gesprek: per module maar één open aanvraag tegelijk.
-- 5. B4-traject afronden na de vier stappen (alleen opleider/OiO).

-- ---------------------------------------------------------------------
-- 1. Zeilcoach of schipper, per inzet
-- ---------------------------------------------------------------------
create type public.kaderfunctie as enum ('zeilcoach', 'schipper');

alter table public.inzet add column kaderfunctie public.kaderfunctie;
alter table public.inzet add constraint inzet_kaderfunctie_alleen_kader
  check (kaderfunctie is null or functie = 'kader');
comment on column public.inzet.kaderfunctie is 'Wat een kaderlid deze week doet: zeilcoach of schipper (uit het rooster).';

-- ---------------------------------------------------------------------
-- 2. Rooster inladen, nu ook met zeilcoach/schipper
-- ---------------------------------------------------------------------
create or replace function public.importeer_rooster(p_seizoen int, p_rijen jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  r jsonb;
  v_persoon uuid; v_activiteit uuid; v_locatie uuid;
  v_tekst text; v_functie public.functie; v_kf public.kaderfunctie;
  v_nieuw int := 0; v_bijgewerkt int := 0;
  v_fouten jsonb := '[]'::jsonb;
  v_regel int := 0;
begin
  if not public.is_opleider() then raise exception 'Alleen een opleider laadt het rooster in'; end if;
  if jsonb_typeof(p_rijen) <> 'array' then raise exception 'Verwacht een lijst met regels'; end if;

  for r in select * from jsonb_array_elements(p_rijen) loop
    v_regel := v_regel + 1;

    select id into v_persoon from auth.users where lower(email) = lower(trim(r ->> 'email'));
    select id into v_activiteit from public.activiteiten where seizoen = p_seizoen and lower(naam) = lower(trim(r ->> 'activiteit'));
    select id into v_locatie from public.locaties where lower(naam) = lower(trim(r ->> 'locatie'));

    v_tekst := lower(trim(coalesce(nullif(trim(r ->> 'functie'), ''), 'kader')));
    v_kf := case when v_tekst in ('zeilcoach', 'zc') then 'zeilcoach'
                 when v_tekst in ('schipper', 'sc') then 'schipper' end;
    v_functie := case when v_kf is not null then 'kader'
                      when v_tekst in ('kader', 'kaderlid') then 'kader'
                      when v_tekst in ('hi', 'hoofdinstructeur') then 'hi'
                      when v_tekst = 'tio' then 'tio'
                      when v_tekst = 'trainer' then 'trainer' end;

    if v_persoon is null or v_activiteit is null or v_locatie is null or v_functie is null then
      v_fouten := v_fouten || jsonb_build_object(
        'regel', v_regel,
        'email', r ->> 'email',
        'reden', concat_ws(', ',
          case when v_persoon    is null then 'onbekend e-mailadres' end,
          case when v_activiteit is null then 'onbekende activiteit' end,
          case when v_locatie    is null then 'onbekende locatie' end,
          case when v_functie    is null then 'onbekende functie' end));
      continue;
    end if;

    insert into public.inzet (activiteit_id, locatie_id, persoon_id, functie, kaderfunctie)
    values (v_activiteit, v_locatie, v_persoon, v_functie, v_kf)
    on conflict (activiteit_id, persoon_id) do update
      set locatie_id = excluded.locatie_id,
          functie = excluded.functie,
          -- "kader" zonder zc/sc laat een eerder ingevulde functie staan
          kaderfunctie = case when excluded.functie = 'kader'
                              then coalesce(excluded.kaderfunctie, public.inzet.kaderfunctie) end,
          -- wie geen kader meer is, heeft ook geen coach meer nodig
          coach_id = case when excluded.functie = 'kader' then public.inzet.coach_id end;
    if (select xmax = 0 from public.inzet where activiteit_id = v_activiteit and persoon_id = v_persoon) then
      v_nieuw := v_nieuw + 1;
    else
      v_bijgewerkt := v_bijgewerkt + 1;
    end if;

    if v_functie = 'kader' then
      insert into public.deelnames (profiel_id, traject_id) values (v_persoon, 'kader')
      on conflict do nothing;
    end if;
  end loop;

  return jsonb_build_object('nieuw', v_nieuw, 'bijgewerkt', v_bijgewerkt, 'niet_ingeladen', v_fouten);
end $$;

-- ---------------------------------------------------------------------
-- 3. Tijdlijn van een kadertraject
-- Opmerkingen, mijlpalen (en intrekkingen), go-aanvragen, B4 en afgesloten weken.
-- Alleen voor wie het traject mag inzien. Namen en rol van de schrijver staan erbij,
-- ook als je die persoon zelf niet kent (het kaderlid ziet alles wat over hem of haar
-- wordt geschreven, en door wie).
-- ---------------------------------------------------------------------
create function public.rol_label(p uuid, p_kaderlid uuid)
returns text language sql stable security definer set search_path = '' as $$
  select case
    when p = p_kaderlid then 'kaderlid'
    when exists (select 1 from public.rollen where profiel_id = p and rol = 'opleider') then 'opleider'
    when exists (select 1 from public.rollen where profiel_id = p and rol = 'oio') then 'OiO'
    when exists (select 1 from public.rollen where profiel_id = p and rol = 'hi') then 'HI'
    when exists (select 1 from public.rollen where profiel_id = p and rol = 'beheerder') then 'beheerder'
    else '' end;
$$;

create function public.tijdlijn(p_deelname uuid)
returns table (op timestamptz, soort text, wie text, tekst text, mijlpaal boolean, bewerkt boolean, opmerking_id uuid, eigen boolean)
language sql stable security definer set search_path = '' as $$
  with d as (
    select id, profiel_id from public.deelnames
    where id = p_deelname and public.mag_deelname_inzien(id)
  ),
  regels as (
    -- opmerkingen
    select o.aangemaakt_op as op, 'opmerking' as soort, o.auteur_id as door, o.tekst,
           false as mijlpaal, o.bewerkt_op is not null as bewerkt, o.id as opmerking_id
    from public.opmerkingen o join d on d.id = o.deelname_id
    union all
    -- mijlpalen
    select m.op, 'mijlpaal', m.door,
           case when mo.afsluiting = 'stappen' then 'B4-traject afgerond. PvB 4.7 kan worden aangevraagd.'
                when m.soort = 'go' then 'Go gegeven op module ' || mo.code || coalesce(' (' || mo.pvb || ')', '') || '.'
                else 'Module ' || mo.code || ' afgerond.' end
           || coalesce(' ' || nullif(trim(m.toelichting), ''), ''),
           true, false, null::uuid
    from public.mijlpalen m join d on d.id = m.deelname_id join public.modules mo on mo.id = m.module_id
    union all
    select m.ingetrokken_op, 'ingetrokken', m.ingetrokken_door,
           case when m.soort = 'go' then 'Go op module ' || mo.code else 'Afronding van module ' || mo.code end || ' ingetrokken.',
           false, false, null
    from public.mijlpalen m join d on d.id = m.deelname_id join public.modules mo on mo.id = m.module_id
    where m.ingetrokken_op is not null
    union all
    -- go-aanvragen
    select g.aangevraagd_op, 'go-aanvraag', d.profiel_id,
           'Go-gesprek aangevraagd voor module ' || mo.code || '.' || coalesce(' ' || nullif(trim(g.toelichting), ''), ''),
           false, false, null
    from public.go_aanvragen g join d on d.id = g.deelname_id join public.modules mo on mo.id = g.module_id
    union all
    -- B4
    select b.aangemeld_op, 'b4', d.profiel_id, 'Aangemeld voor het B4-traject.', false, false, null
    from public.b4_traject b join d on d.id = b.deelname_id
    union all
    select b.start_go_op, 'b4', b.start_go_door, 'Start-go voor het B4-traject.', true, false, null
    from public.b4_traject b join d on d.id = b.deelname_id where b.start_go_op is not null
    union all
    select s.afgetekend_op, 'b4', s.afgetekend_door,
           'B4-traject: stap ' || s.stap || ' (' ||
           (array['Meekijken', 'Samen beoordelen en onderdelen uitvoeren', 'Onder auspiciën afnemen', 'Portfolio en PvB 4.7 afronden'])[s.stap]
           || ') afgetekend.', false, false, null
    from public.b4_stappen s join d on d.id = s.deelname_id
    union all
    -- afgesloten weken: alle focusclusters bevestigd
    select max(f.bevestigd_op), 'week', null::uuid,
           a.naam || ' · ' || l.naam || ' afgesloten: '
           || count(*) filter (where f.bevestigd_stand = 'beheerst') || ' cluster(s) beheerst, '
           || count(*) filter (where f.bevestigd_stand <> 'beheerst') || ' nog bezig.'
           || coalesce(' Coach: ' || c.naam || '.', ''),
           false, false, null
    from d
    join public.inzet z on z.persoon_id = d.profiel_id and z.functie = 'kader'
    join public.activiteiten a on a.id = z.activiteit_id
    join public.locaties l on l.id = z.locatie_id
    left join public.profielen c on c.id = z.coach_id
    join public.focus f on f.inzet_id = z.id
    group by z.id, a.naam, l.naam, c.naam
    having bool_and(f.bevestigd_op is not null)
  )
  select r.op, r.soort,
         case when r.door is null then 'Systeem'
              else coalesce(p.naam, 'Onbekend') || coalesce(nullif(' · ' || public.rol_label(r.door, d.profiel_id), ' · '), '') end,
         r.tekst, r.mijlpaal, r.bewerkt, r.opmerking_id, r.door = auth.uid()
  from regels r cross join d
  left join public.profielen p on p.id = r.door
  order by r.op desc;
$$;

revoke execute on function public.rol_label(uuid, uuid) from public, anon;
revoke execute on function public.tijdlijn(uuid) from public, anon;
grant execute on function public.rol_label(uuid, uuid), public.tijdlijn(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 4. Eén open go-aanvraag per module
-- ---------------------------------------------------------------------
create unique index go_aanvragen_een_open on public.go_aanvragen (deelname_id, module_id) where status = 'open';

-- Alleen voor modules met een go (C en D)
create or replace function public.check_go_aanvraag()
returns trigger language plpgsql set search_path = '' as $$
begin
  if not exists (select 1 from public.modules where id = new.module_id and afsluiting = 'go') then
    raise exception 'Een go-gesprek vraag je alleen aan voor een module met een go';
  end if;
  if exists (select 1 from public.mijlpalen where deelname_id = new.deelname_id and module_id = new.module_id and ingetrokken_op is null) then
    raise exception 'Op deze module is de go al gegeven';
  end if;
  return new;
end $$;
create trigger go_aanvraag_controle before insert on public.go_aanvragen
  for each row execute function public.check_go_aanvraag();
revoke execute on function public.check_go_aanvraag() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 5. B4-traject afronden
-- ---------------------------------------------------------------------
create function public.rond_b4_af(p_deelname uuid, p_toelichting text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_module uuid; v_id uuid;
begin
  if not public.is_opleider() then raise exception 'Het B4-traject rondt alleen een opleider of OiO af'; end if;
  select m.id into v_module from public.modules m join public.deelnames d on d.traject_id = m.traject_id
   where d.id = p_deelname and m.afsluiting = 'stappen';
  if v_module is null then raise exception 'Geen B4-module in dit traject'; end if;
  if (select count(*) from public.b4_stappen where deelname_id = p_deelname) < 4 then
    raise exception 'Eerst alle vier stappen aftekenen';
  end if;
  insert into public.mijlpalen (deelname_id, module_id, soort, toelichting, door)
  values (p_deelname, v_module, 'afgerond', p_toelichting, auth.uid())
  returning id into v_id;
  return v_id;
end $$;

revoke execute on function public.rond_b4_af(uuid, text) from public, anon;
grant execute on function public.rond_b4_af(uuid, text) to authenticated;

-- ---------------------------------------------------------------------
-- 6. Een opleider of OiO als coach begeleidt A tot en met D
-- Tot nu toe kon een kaderlid in een week met een opleider als coach geen focus in C of D
-- kiezen (alleen HI-bevoegdheden telden). Zoals in demo v0.9: opleider/OiO als coach mag A–D.
-- ---------------------------------------------------------------------
create or replace function public.coach_bevoegd(i uuid, m uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.modules where id = m and afsluiting = 'coach')
      or exists (select 1 from public.inzet z
                 join public.activiteiten a on a.id = z.activiteit_id
                 join public.hi_bevoegdheden b on b.profiel_id = z.coach_id
                                              and b.seizoen = a.seizoen and b.module_id = m
                 join public.modules mo on mo.id = m and mo.afsluiting = 'go'
                 where z.id = i)
      or exists (select 1 from public.inzet z
                 join public.rollen r on r.profiel_id = z.coach_id and r.rol in ('opleider', 'oio')
                 join public.modules mo on mo.id = m and mo.afsluiting = 'go'
                 where z.id = i);
$$;

-- Welke modules begeleidt de coach van deze week? Voor de tekst bij de coach en de focuskeuze.
-- Anders dan bevoegde_modules telt hier niet mee of jij zelf opleider bent.
create function public.modules_van_coach(p_inzet uuid)
returns setof uuid language sql stable security definer set search_path = '' as $$
  select m.id from public.modules m
  where m.afsluiting <> 'stappen'
    and public.mag_inzet_inzien(p_inzet)
    and public.coach_bevoegd(p_inzet, m.id);
$$;
revoke execute on function public.modules_van_coach(uuid) from public, anon;
grant execute on function public.modules_van_coach(uuid) to authenticated;
