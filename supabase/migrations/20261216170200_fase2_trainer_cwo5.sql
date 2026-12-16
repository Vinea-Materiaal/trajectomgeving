-- Fase 2: traject van een trainer (TiO) en het CWO V-logboek. Besluiten Tobias 16 december 2026.
-- 1. Activiteiten: veld "vast" (staat vast / nog niet vast) voor de opleidingsmomenten.
-- 2. Rechten per traject: wie een kaderlid coacht, ziet niet automatisch het trainerstraject
--    van die persoon, en andersom. Een opleidingsmoment werkt als een kampweek (inzet met functie tio,
--    de coach is de begeleider).
-- 3. Wie begeleidt wat in het trainerstraject: opleider/OiO alles, trainer (I4, ook examinator) A en D,
--    HI B en C. In de meiopleiding geen module A.
-- 4. Afsluiting 'akkoord': alleen opleider/OiO. Module A sluit je af via het CWO V-diploma.
-- 5. CWO V-logboek: de deelnemer opent het zelf en kiest de verantwoordelijk opleider. De opleider houdt
--    "mag aftekenen" bij; een trainer op die lijst ziet het hele logboek en tekent zijn dagdelen af.
--    Geen pasnummer, geboortedatum of geboorteplaats (AVG).

-- ---------------------------------------------------------------------
-- 1. Activiteiten
-- ---------------------------------------------------------------------
alter table public.activiteiten add column vast boolean not null default true;
comment on column public.activiteiten.vast is 'Staat de datum vast? (Voor opleidingsmomenten die nog niet vast staan.)';

-- ---------------------------------------------------------------------
-- 2. Rechten per traject
-- ---------------------------------------------------------------------
create function public.traject_van_functie(f public.functie)
returns text language sql immutable set search_path = '' as $$
  select case f when 'kader' then 'kader' when 'tio' then 'trainer' end;
$$;

create function public.functie_van_traject(t text)
returns public.functie language sql immutable set search_path = '' as $$
  select case t when 'kader' then 'kader'::public.functie when 'trainer' then 'tio'::public.functie end;
$$;

-- Mag ik het traject t van persoon p inzien?
-- Zelf, opleider/OiO, de coach of begeleider in een open week of open moment,
-- en (alleen bij het kadertraject) de HI op dezelfde locatie in een open week.
create function public.mag_inzien(p uuid, t text)
returns boolean language sql stable security definer set search_path = '' as $$
  select p = auth.uid()
      or public.is_opleider()
      or exists (
           select 1 from public.inzet k
           join public.activiteiten a on a.id = k.activiteit_id
           where k.persoon_id = p
             and k.functie = public.functie_van_traject(t)
             and current_date between a.start and a.open_tot
             and ( k.coach_id = auth.uid()
                   or ( t = 'kader'
                        and exists (select 1 from public.inzet h
                                    where h.activiteit_id = k.activiteit_id
                                      and h.locatie_id = k.locatie_id
                                      and h.persoon_id = auth.uid()
                                      and h.functie = 'hi') ) ));
$$;

-- Bestaande functies volgen nu het traject
create or replace function public.mag_persoon_inzien(p uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.mag_inzien(p, 'kader') or public.mag_inzien(p, 'trainer');
$$;

create or replace function public.mag_deelname_inzien(d uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.deelnames where id = d and public.mag_inzien(profiel_id, traject_id));
$$;

create or replace function public.mag_inzet_inzien(i uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.inzet
                 where id = i
                   and ( persoon_id = auth.uid()
                         or public.is_opleider()
                         or ( public.traject_van_functie(functie) is not null
                              and public.mag_inzien(persoon_id, public.traject_van_functie(functie)) ) ));
$$;

drop policy deelnames_lezen on public.deelnames;
create policy deelnames_lezen on public.deelnames for select to authenticated
  using (public.mag_inzien(profiel_id, traject_id));

-- ---------------------------------------------------------------------
-- 3. Wie begeleidt wat
-- ---------------------------------------------------------------------
-- Past module m bij deze inzet? Zelfde traject; in de meiopleiding geen module A van het trainerstraject.
create function public.module_past(i uuid, m uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.inzet z
                 join public.activiteiten a on a.id = z.activiteit_id
                 join public.modules mo on mo.id = m
                 where z.id = i
                   and mo.traject_id = public.traject_van_functie(z.functie)
                   and mo.afsluiting <> 'stappen'
                   and not (mo.traject_id = 'trainer' and mo.code = 'A' and a.soort = 'meiopleiding'));
$$;

create or replace function public.coach_bevoegd(i uuid, m uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.module_past(i, m) and exists (
    select 1 from public.inzet z
    join public.activiteiten a on a.id = z.activiteit_id
    join public.modules mo on mo.id = m
    where z.id = i
      and (
        -- Kadertraject: A/B elke coach; C/D met bevoegdheid van dit seizoen, of een opleider/OiO als coach
        ( mo.traject_id = 'kader'
          and ( mo.afsluiting = 'coach'
                or ( mo.afsluiting = 'go'
                     and ( exists (select 1 from public.hi_bevoegdheden b
                                   where b.profiel_id = z.coach_id and b.seizoen = a.seizoen and b.module_id = m)
                           or exists (select 1 from public.rollen r
                                      where r.profiel_id = z.coach_id and r.rol in ('opleider', 'oio')) ) ) ) )
        -- Trainerstraject: opleider/OiO alles, trainer (I4, ook examinator) A en D, HI B en C
        or ( mo.traject_id = 'trainer'
             and exists (select 1 from public.rollen r
                         where r.profiel_id = z.coach_id
                           and ( r.rol in ('opleider', 'oio')
                                 or (r.rol = 'trainer' and mo.code in ('A', 'D'))
                                 or (r.rol = 'hi' and mo.code in ('B', 'C')) )) )
      ));
$$;

create or replace function public.bevoegde_modules(p_inzet uuid)
returns setof uuid language sql stable security definer set search_path = '' as $$
  select m.id from public.modules m
  where public.module_past(p_inzet, m.id)
    and public.mag_inzet_inzien(p_inzet)
    and (public.is_opleider() or public.coach_bevoegd(p_inzet, m.id));
$$;

create or replace function public.modules_van_coach(p_inzet uuid)
returns setof uuid language sql stable security definer set search_path = '' as $$
  select m.id from public.modules m
  where public.mag_inzet_inzien(p_inzet)
    and public.coach_bevoegd(p_inzet, m.id);
$$;

create or replace function public.voeg_focus_toe(p_inzet uuid, p_cluster uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_inzet public.inzet;
  v_module uuid;
  v_id uuid;
begin
  select * into v_inzet from public.inzet where id = p_inzet;
  if not found then raise exception 'Onbekende inzet'; end if;
  select module_id into v_module from public.clusters where id = p_cluster;
  if v_module is null then raise exception 'Onbekend cluster'; end if;

  if exists (select 1 from public.modules where id = v_module and afsluiting = 'stappen') then
    raise exception 'Deze module werkt met stappen, niet met een weekfocus';
  end if;
  if not public.module_past(p_inzet, v_module) then
    raise exception 'Dit cluster hoort niet bij dit traject of dit moment';
  end if;

  if not public.is_opleider() then
    if not public.activiteit_open(v_inzet.activiteit_id) then
      raise exception 'Deze week is gesloten';
    end if;
    if v_inzet.persoon_id <> auth.uid() and coalesce(v_inzet.coach_id <> auth.uid(), true) then
      raise exception 'Alleen de deelnemer of de coach kiest de focus';
    end if;
    if not public.coach_bevoegd(p_inzet, v_module) then
      raise exception 'Deze module valt buiten wat de coach of begeleider mag begeleiden';
    end if;
  end if;

  if (select count(*) from public.focus where inzet_id = p_inzet) >= 3 then
    raise exception 'Kies maximaal drie focusclusters per week';
  end if;

  insert into public.focus (inzet_id, cluster_id) values (p_inzet, p_cluster) returning id into v_id;

  insert into public.clusterstand (deelname_id, cluster_id, stand, gewijzigd_door)
  select d.id, p_cluster, 'mee_bezig', auth.uid()
  from public.deelnames d
  join public.modules m on m.traject_id = d.traject_id and m.id = v_module
  where d.profiel_id = v_inzet.persoon_id
  on conflict (deelname_id, cluster_id) do update
    set stand = 'mee_bezig', gewijzigd_door = auth.uid(), gewijzigd_op = now()
    where public.clusterstand.stand = 'nog_niet';

  return v_id;
end $$;

-- ---------------------------------------------------------------------
-- 4. Afronden, ook met 'akkoord'
-- ---------------------------------------------------------------------
create or replace function public.sluit_module_af(p_deelname uuid, p_module uuid, p_toelichting text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_mod public.modules; v_persoon uuid; v_traject text; v_id uuid;
begin
  select * into v_mod from public.modules where id = p_module;
  if not found then raise exception 'Onbekende module'; end if;
  select profiel_id, traject_id into v_persoon, v_traject from public.deelnames where id = p_deelname;
  if v_persoon is null then raise exception 'Onbekende deelname'; end if;
  if v_mod.traject_id <> v_traject then raise exception 'Deze module hoort niet bij dit traject'; end if;

  if v_mod.afsluiting = 'stappen' then
    raise exception 'Deze module sluit je af via de vier stappen';
  elsif v_mod.afsluiting = 'akkoord' then
    if not public.is_opleider() then raise exception 'Akkoord op deze module geeft alleen een opleider of OiO'; end if;
    if v_traject = 'trainer' and v_mod.code = 'A' then
      raise exception 'Module A rond je af door het CWO V-diploma te registreren in het logboek';
    end if;
  elsif v_mod.afsluiting = 'go' then
    if not public.is_opleider() then raise exception 'De go op deze module geeft alleen een opleider of OiO'; end if;
  else
    if not public.is_opleider()
       and not exists (select 1 from public.inzet z
                       join public.activiteiten a on a.id = z.activiteit_id
                       where z.persoon_id = v_persoon and z.coach_id = auth.uid()
                         and z.functie = public.functie_van_traject(v_traject)
                         and current_date between a.start and a.open_tot) then
      raise exception 'Alleen de coach van deze week of een opleider rondt deze module af';
    end if;
  end if;

  insert into public.mijlpalen (deelname_id, module_id, soort, toelichting, door)
  values (p_deelname, p_module, case when v_mod.afsluiting = 'go' then 'go' else 'afgerond' end::public.mijlpaal_soort,
          p_toelichting, auth.uid())
  returning id into v_id;

  update public.go_aanvragen set status = 'afgehandeld', afgehandeld_door = auth.uid()
   where deelname_id = p_deelname and module_id = p_module and status <> 'afgehandeld';
  return v_id;
end $$;

-- ---------------------------------------------------------------------
-- Rooster inladen: een TiO krijgt automatisch een traject van een trainer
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
                      when v_tekst in ('tio', 'trainer in opleiding') then 'tio'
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
          kaderfunctie = case when excluded.functie = 'kader'
                              then coalesce(excluded.kaderfunctie, public.inzet.kaderfunctie) end,
          coach_id = case when excluded.functie = public.inzet.functie and excluded.functie in ('kader', 'tio')
                          then public.inzet.coach_id end;
    if (select xmax = 0 from public.inzet where activiteit_id = v_activiteit and persoon_id = v_persoon) then
      v_nieuw := v_nieuw + 1;
    else
      v_bijgewerkt := v_bijgewerkt + 1;
    end if;

    if v_functie in ('kader', 'tio') then
      insert into public.deelnames (profiel_id, traject_id) values (v_persoon, public.traject_van_functie(v_functie))
      on conflict do nothing;
    end if;
  end loop;

  return jsonb_build_object('nieuw', v_nieuw, 'bijgewerkt', v_bijgewerkt, 'niet_ingeladen', v_fouten);
end $$;

-- Rol achter een naam op de tijdlijn (per traject)
create function public.rol_label(p uuid, p_eigenaar uuid, p_traject text)
returns text language sql stable security definer set search_path = '' as $$
  select case
    when p = p_eigenaar then case p_traject when 'kader' then 'kaderlid' when 'trainer' then 'TiO' else 'deelnemer' end
    when exists (select 1 from public.rollen where profiel_id = p and rol = 'opleider') then 'opleider'
    when exists (select 1 from public.rollen where profiel_id = p and rol = 'oio') then 'OiO'
    when p_traject <> 'kader' and exists (select 1 from public.rollen where profiel_id = p and rol = 'trainer') then 'trainer'
    when exists (select 1 from public.rollen where profiel_id = p and rol = 'hi') then 'HI'
    when exists (select 1 from public.rollen where profiel_id = p and rol = 'trainer') then 'trainer'
    when exists (select 1 from public.rollen where profiel_id = p and rol = 'beheerder') then 'beheerder'
    else '' end;
$$;

-- ---------------------------------------------------------------------
-- 5. CWO V-logboek
-- ---------------------------------------------------------------------
create type public.extern_uitkomst as enum ('boven_niveau', 'niet_afgetekend');

create table public.cwo5_logboeken (
  id                  uuid primary key default gen_random_uuid(),
  profiel_id          uuid not null unique references public.profielen (id) on delete cascade,
  opleider_id         uuid not null references public.profielen (id),
  geopend_op          timestamptz not null default now(),
  intern_akkoord_door uuid references public.profielen (id),
  intern_akkoord_op   timestamptz,
  verstuurd_door      uuid references public.profielen (id),
  verstuurd_op        timestamptz,
  diploma_door        uuid references public.profielen (id),
  diploma_op          timestamptz
);
comment on table public.cwo5_logboeken is 'CWO V-logboek (doortrainen niveau V), één per persoon. Geen pasnummer, geboortedatum of geboorteplaats.';

create table public.cwo5_aftekenaars (
  logboek_id uuid not null references public.cwo5_logboeken (id) on delete cascade,
  profiel_id uuid not null references public.profielen (id) on delete cascade,
  primary key (logboek_id, profiel_id)
);
comment on table public.cwo5_aftekenaars is 'Lijst "mag aftekenen": wie dagdelen in dit logboek mag aftekenen. Houdt de opleider bij.';

create table public.cwo5_dagdelen (
  id              uuid primary key default gen_random_uuid(),
  logboek_id      uuid not null references public.cwo5_logboeken (id) on delete cascade,
  datum           date not null,
  moment          text,
  leervraag       text not null check (length(leervraag) between 1 and 2000),
  trainer_id      uuid not null references public.profielen (id),
  afgetekend_door uuid references public.profielen (id),
  afgetekend_op   timestamptz,
  aangemaakt_op   timestamptz not null default now(),
  bewerkt_op      timestamptz
);
create index on public.cwo5_dagdelen (logboek_id);

create table public.cwo5_extern (
  id               uuid primary key default gen_random_uuid(),
  logboek_id       uuid not null references public.cwo5_logboeken (id) on delete cascade,
  data             text not null check (length(data) between 1 and 200),
  trainers         text not null check (length(trainers) between 1 and 500),
  uitkomst         public.extern_uitkomst not null,
  terugkoppeling   text,
  geregistreerd_door uuid not null references public.profielen (id),
  geregistreerd_op timestamptz not null default now()
);
comment on column public.cwo5_extern.trainers is 'Alleen de namen van de externe trainers (minimaal twee), geen pasnummers.';

alter table public.cwo5_logboeken   enable row level security;
alter table public.cwo5_aftekenaars enable row level security;
alter table public.cwo5_dagdelen    enable row level security;
alter table public.cwo5_extern      enable row level security;

-- Mag ik dit logboek zien? Eigenaar, opleider/OiO, of op de lijst "mag aftekenen".
create function public.mag_logboek_inzien(l uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_opleider()
      or exists (select 1 from public.cwo5_logboeken where id = l and profiel_id = auth.uid())
      or exists (select 1 from public.cwo5_aftekenaars where logboek_id = l and profiel_id = auth.uid());
$$;

create policy cwo5_logboeken_lezen   on public.cwo5_logboeken   for select to authenticated using (public.mag_logboek_inzien(id));
create policy cwo5_aftekenaars_lezen on public.cwo5_aftekenaars for select to authenticated using (public.mag_logboek_inzien(logboek_id));
create policy cwo5_dagdelen_lezen    on public.cwo5_dagdelen    for select to authenticated using (public.mag_logboek_inzien(logboek_id));
create policy cwo5_extern_lezen      on public.cwo5_extern      for select to authenticated using (public.mag_logboek_inzien(logboek_id));

-- Lezen mag (RLS beslist welke rijen); schrijven gaat alleen via de functies hieronder.
grant select on public.cwo5_logboeken, public.cwo5_aftekenaars, public.cwo5_dagdelen, public.cwo5_extern to authenticated;
revoke all on public.cwo5_logboeken, public.cwo5_aftekenaars, public.cwo5_dagdelen, public.cwo5_extern from anon;

-- Namen: de deelnemer kent de trainers op zijn lijst, een trainer kent de deelnemers waarbij hij op de lijst staat
create or replace function public.ken_persoon(p uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.mag_persoon_inzien(p)
      or public.is_beheerder()
      or exists (select 1 from public.inzet mijn
                 join public.inzet ander on ander.activiteit_id = mijn.activiteit_id
                                        and ander.locatie_id = mijn.locatie_id
                 where mijn.persoon_id = auth.uid() and ander.persoon_id = p)
      or exists (select 1 from public.inzet where persoon_id = auth.uid() and coach_id = p)
      or exists (select 1 from public.rollen where profiel_id = p and rol in ('opleider', 'oio'))
      or exists (select 1 from public.cwo5_logboeken l join public.cwo5_aftekenaars a on a.logboek_id = l.id
                 where (l.profiel_id = auth.uid() and a.profiel_id = p)
                    or (l.profiel_id = p and a.profiel_id = auth.uid()));
$$;

-- Helpers voor de functies
create function public.cwo5_eigenaar(l uuid)
returns uuid language sql stable security definer set search_path = '' as $$
  select profiel_id from public.cwo5_logboeken where id = l;
$$;

-- De deelnemer opent het eigen logboek en kiest de verantwoordelijk opleider
create function public.open_cwo5_logboek(p_opleider uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if auth.uid() is null then raise exception 'Log eerst in'; end if;
  if not exists (select 1 from public.rollen where profiel_id = p_opleider and rol in ('opleider', 'oio')) then
    raise exception 'Kies een opleider of OiO als verantwoordelijk opleider';
  end if;
  insert into public.cwo5_logboeken (profiel_id, opleider_id) values (auth.uid(), p_opleider)
  returning id into v_id;
  insert into public.cwo5_aftekenaars values (v_id, p_opleider);
  return v_id;
end $$;

-- Opleider: verantwoordelijk opleider wijzigen
create function public.zet_cwo5_opleider(p_logboek uuid, p_opleider uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_opleider() then raise exception 'Alleen een opleider wijzigt de verantwoordelijk opleider'; end if;
  if not exists (select 1 from public.rollen where profiel_id = p_opleider and rol in ('opleider', 'oio')) then
    raise exception 'Kies een opleider of OiO';
  end if;
  update public.cwo5_logboeken set opleider_id = p_opleider where id = p_logboek;
  insert into public.cwo5_aftekenaars values (p_logboek, p_opleider) on conflict do nothing;
end $$;

-- Opleider: lijst "mag aftekenen"
create function public.zet_aftekenaar(p_logboek uuid, p_profiel uuid, p_mag boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_opleider() then raise exception 'Alleen een opleider houdt de lijst "mag aftekenen" bij'; end if;
  if p_mag then
    if p_profiel = public.cwo5_eigenaar(p_logboek) then raise exception 'Je kunt niet je eigen dagdelen aftekenen'; end if;
    insert into public.cwo5_aftekenaars values (p_logboek, p_profiel) on conflict do nothing;
  else
    if p_profiel = (select opleider_id from public.cwo5_logboeken where id = p_logboek) then
      raise exception 'De verantwoordelijk opleider blijft op de lijst';
    end if;
    delete from public.cwo5_aftekenaars where logboek_id = p_logboek and profiel_id = p_profiel;
  end if;
end $$;

-- Deelnemer of opleider: dagdeel toevoegen, wijzigen of weghalen (zolang niet afgetekend)
create function public.bewaar_dagdeel(p_logboek uuid, p_dagdeel uuid, p_datum date, p_moment text, p_leervraag text, p_trainer uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_l public.cwo5_logboeken; v_id uuid;
begin
  select * into v_l from public.cwo5_logboeken where id = p_logboek;
  if not found then raise exception 'Onbekend logboek'; end if;
  if v_l.profiel_id <> auth.uid() and not public.is_opleider() then
    raise exception 'Alleen de deelnemer of een opleider vult dagdelen in';
  end if;
  if v_l.intern_akkoord_op is not null then raise exception 'De 36 uur intern zijn al akkoord'; end if;
  if not exists (select 1 from public.cwo5_aftekenaars where logboek_id = p_logboek and profiel_id = p_trainer) then
    raise exception 'Kies een trainer van de lijst "mag aftekenen"';
  end if;
  if p_dagdeel is null then
    if (select count(*) from public.cwo5_dagdelen where logboek_id = p_logboek) >= 12 then
      raise exception 'Deel 1 heeft twaalf dagdelen van drie uur';
    end if;
    insert into public.cwo5_dagdelen (logboek_id, datum, moment, leervraag, trainer_id)
    values (p_logboek, p_datum, nullif(trim(p_moment), ''), trim(p_leervraag), p_trainer)
    returning id into v_id;
  else
    update public.cwo5_dagdelen
       set datum = p_datum, moment = nullif(trim(p_moment), ''), leervraag = trim(p_leervraag), trainer_id = p_trainer, bewerkt_op = now()
     where id = p_dagdeel and logboek_id = p_logboek and afgetekend_op is null
    returning id into v_id;
    if v_id is null then raise exception 'Een afgetekend dagdeel kun je niet meer wijzigen'; end if;
  end if;
  return v_id;
end $$;

create function public.verwijder_dagdeel(p_dagdeel uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_l uuid;
begin
  select logboek_id into v_l from public.cwo5_dagdelen where id = p_dagdeel and afgetekend_op is null;
  if v_l is null then raise exception 'Een afgetekend dagdeel kun je niet weghalen'; end if;
  if public.cwo5_eigenaar(v_l) <> auth.uid() and not public.is_opleider() then
    raise exception 'Alleen de deelnemer of een opleider haalt een dagdeel weg';
  end if;
  delete from public.cwo5_dagdelen where id = p_dagdeel;
end $$;

-- Trainer (op de lijst en bij dit dagdeel) of opleider: dagdeel aftekenen
create function public.teken_dagdeel_af(p_dagdeel uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_d public.cwo5_dagdelen;
begin
  select * into v_d from public.cwo5_dagdelen where id = p_dagdeel;
  if not found then raise exception 'Onbekend dagdeel'; end if;
  if v_d.afgetekend_op is not null then raise exception 'Dit dagdeel is al afgetekend'; end if;
  if not public.is_opleider()
     and not (v_d.trainer_id = auth.uid()
              and exists (select 1 from public.cwo5_aftekenaars where logboek_id = v_d.logboek_id and profiel_id = auth.uid())) then
    raise exception 'Alleen de trainer van dit dagdeel (op de lijst "mag aftekenen") of een opleider tekent af';
  end if;
  update public.cwo5_dagdelen set afgetekend_door = auth.uid(), afgetekend_op = now() where id = p_dagdeel;
end $$;

-- Opleider: akkoord op 36 uur intern, externe training, verstuurd, diploma
create function public.cwo5_stap(p_logboek uuid, p_stap text)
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
    -- Bij een TiO telt het diploma als afsluiting van module A
    select d.id, m.id into v_d, v_a from public.deelnames d
      join public.modules m on m.traject_id = d.traject_id and m.code = 'A'
     where d.profiel_id = v_l.profiel_id and d.traject_id = 'trainer';
    if v_d is not null and not exists (select 1 from public.mijlpalen where deelname_id = v_d and module_id = v_a and ingetrokken_op is null) then
      insert into public.mijlpalen (deelname_id, module_id, soort, toelichting, door)
      values (v_d, v_a, 'afgerond', 'CWO V-diploma geregistreerd.', auth.uid());
    end if;
  else
    raise exception 'Onbekende stap';
  end if;
end $$;

create function public.registreer_extern(p_logboek uuid, p_data text, p_trainers text, p_uitkomst public.extern_uitkomst, p_terugkoppeling text default null)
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
  insert into public.cwo5_extern (logboek_id, data, trainers, uitkomst, terugkoppeling, geregistreerd_door)
  values (p_logboek, trim(p_data), trim(p_trainers), p_uitkomst, nullif(trim(p_terugkoppeling), ''), auth.uid())
  returning id into v_id;
  return v_id;
end $$;

-- Tijdlijn van een CWO V-logboek
create function public.cwo5_tijdlijn(p_logboek uuid)
returns table (op timestamptz, soort text, wie text, tekst text, mijlpaal boolean, bewerkt boolean, opmerking_id uuid, eigen boolean)
language sql stable security definer set search_path = '' as $$
  with l as (select * from public.cwo5_logboeken where id = p_logboek and public.mag_logboek_inzien(id)),
  regels as (
    select l.geopend_op as op, 'cwo5' as soort, l.profiel_id as door, 'CWO V-logboek geopend.' as tekst, false as mijlpaal from l
    union all
    select d.afgetekend_op, 'cwo5', d.afgetekend_door,
           'CWO V-logboek: dagdeel van ' || to_char(d.datum, 'DD-MM-YYYY') || ' afgetekend ('
           || 3 * row_number() over (order by d.afgetekend_op) || '/36 uur).', false
    from public.cwo5_dagdelen d join l on l.id = d.logboek_id where d.afgetekend_op is not null
    union all
    select l.intern_akkoord_op, 'cwo5', l.intern_akkoord_door, 'Akkoord op 36 uur interne training (CWO V).', true from l where l.intern_akkoord_op is not null
    union all
    select e.geregistreerd_op, 'cwo5', e.geregistreerd_door,
           'Externe training ' || e.data || ': ' || case e.uitkomst when 'boven_niveau' then 'afgetekend, gemiddeld boven niveau IV.' else 'niet afgetekend.' end, e.uitkomst = 'boven_niveau'
    from public.cwo5_extern e join l on l.id = e.logboek_id
    union all
    select l.verstuurd_op, 'cwo5', l.verstuurd_door, 'CWO V-logboek met verslag verstuurd naar het CWO.', true from l where l.verstuurd_op is not null
    union all
    select l.diploma_op, 'cwo5', l.diploma_door, 'CWO V-diploma geregistreerd.', true from l where l.diploma_op is not null
  )
  select r.op, r.soort,
         coalesce(p.naam, 'Onbekend') || coalesce(nullif(' · ' || public.rol_label(r.door, l.profiel_id, 'cwo5'), ' · '), ''),
         r.tekst, r.mijlpaal, false, null::uuid, r.door = auth.uid()
  from regels r cross join l left join public.profielen p on p.id = r.door
  order by r.op desc;
$$;

-- ---------------------------------------------------------------------
-- Tijdlijn van een traject, nu ook voor het trainerstraject
-- ---------------------------------------------------------------------

create or replace function public.tijdlijn(p_deelname uuid)
returns table (op timestamptz, soort text, wie text, tekst text, mijlpaal boolean, bewerkt boolean, opmerking_id uuid, eigen boolean)
language sql stable security definer set search_path = '' as $$
  with d as (
    select id, profiel_id, traject_id from public.deelnames
    where id = p_deelname and public.mag_deelname_inzien(id)
  ),
  regels as (
    select o.aangemaakt_op as op, 'opmerking' as soort, o.auteur_id as door, o.tekst,
           false as mijlpaal, o.bewerkt_op is not null as bewerkt, o.id as opmerking_id
    from public.opmerkingen o join d on d.id = o.deelname_id
    union all
    select m.op, 'mijlpaal', m.door,
           case when mo.afsluiting = 'stappen' then 'B4-traject afgerond. PvB 4.7 kan worden aangevraagd.'
                when mo.afsluiting = 'akkoord' and mo.code = 'A' then 'CWO V-diploma geregistreerd (module A).'
                when mo.afsluiting = 'akkoord' and mo.pvb is not null then 'Akkoord ' || mo.pvb || ' (module ' || mo.code || ').'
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
    select g.aangevraagd_op, 'go-aanvraag', d.profiel_id,
           'Go-gesprek aangevraagd voor module ' || mo.code || '.' || coalesce(' ' || nullif(trim(g.toelichting), ''), ''),
           false, false, null
    from public.go_aanvragen g join d on d.id = g.deelname_id join public.modules mo on mo.id = g.module_id
    union all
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
    select max(f.bevestigd_op), 'week', null::uuid,
           a.naam || ' · ' || l.naam || ' afgesloten: '
           || count(*) filter (where f.bevestigd_stand = 'beheerst') || ' cluster(s) beheerst, '
           || count(*) filter (where f.bevestigd_stand <> 'beheerst') || ' nog bezig.'
           || coalesce(case when d.traject_id = 'trainer' then ' Begeleider: ' else ' Coach: ' end || c.naam || '.', ''),
           false, false, null
    from d
    join public.inzet z on z.persoon_id = d.profiel_id and z.functie = public.functie_van_traject(d.traject_id)
    join public.activiteiten a on a.id = z.activiteit_id
    join public.locaties l on l.id = z.locatie_id
    left join public.profielen c on c.id = z.coach_id
    join public.focus f on f.inzet_id = z.id
    group by z.id, a.naam, l.naam, c.naam, d.traject_id
    having bool_and(f.bevestigd_op is not null)
  )
  select r.op, r.soort,
         case when r.door is null then 'Systeem'
              else coalesce(p.naam, 'Onbekend') || coalesce(nullif(' · ' || public.rol_label(r.door, d.profiel_id, d.traject_id), ' · '), '') end,
         r.tekst, r.mijlpaal, r.bewerkt, r.opmerking_id, r.door = auth.uid()
  from regels r cross join d
  left join public.profielen p on p.id = r.door
  order by r.op desc;
$$;

drop function public.rol_label(uuid, uuid);

-- ---------------------------------------------------------------------
-- Rechten op functies en audit
-- ---------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated;
revoke execute on function public.nieuw_account(), public.zet_bewerkt(), public.audit(), public.check_go_aanvraag() from authenticated;

do $$
declare t text;
begin
  foreach t in array array['cwo5_logboeken', 'cwo5_aftekenaars', 'cwo5_dagdelen', 'cwo5_extern', 'activiteiten']
  loop
    execute format('create trigger audit after insert or update or delete on public.%I
                    for each row execute function public.audit()', t);
  end loop;
end $$;
