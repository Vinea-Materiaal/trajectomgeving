-- =====================================================================
-- Trajectomgeving – basis datamodel en rechten voor het kadertraject
-- Versie 1 (16 december 2026), akkoord Tobias.
--
-- Uitgangspunten
-- * Rechten liggen in de database (RLS), niet in de app.
-- * Lezen mag via de tabellen (met RLS). Gevoelige schrijfacties lopen
--   via functies (RPC) die zelf controleren wie wat mag.
-- * Gebruikers kunnen hun eigen invoer corrigeren; alleen een beheerder
--   verwijdert. Alles wat ertoe doet komt in audit_log.
-- * Een week is open van de startdatum t/m 'open_tot' (de maandag na het
--   wisselweekend). Daarna zien coach en meelezende HI het traject niet meer.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Keuzelijsten
-- ---------------------------------------------------------------------
create type public.rol as enum ('kaderlid', 'hi', 'opleider', 'oio', 'trainer', 'tio', 'beheerder');
create type public.stand as enum ('nog_niet', 'mee_bezig', 'beheerst');
create type public.afsluiting as enum ('coach', 'go', 'stappen');
create type public.activiteit_soort as enum ('zomerweek', 'voorseizoen', 'naseizoen', 'trainingsweekend', 'meiopleiding');
create type public.functie as enum ('kader', 'hi', 'tio', 'trainer');
create type public.mijlpaal_soort as enum ('afgerond', 'go');
create type public.aanvraag_status as enum ('open', 'ingepland', 'afgehandeld');

-- ---------------------------------------------------------------------
-- Mensen
-- ---------------------------------------------------------------------
create table public.profielen (
  id            uuid primary key references auth.users (id) on delete cascade,
  naam          text not null,
  actief        boolean not null default true,
  aangemaakt_op timestamptz not null default now()
);
comment on table public.profielen is 'Eén rij per account. Het e-mailadres staat alleen in auth.users.';

create table public.rollen (
  profiel_id uuid not null references public.profielen (id) on delete cascade,
  rol        public.rol not null,
  primary key (profiel_id, rol)
);

-- ---------------------------------------------------------------------
-- Inhoud van de trajecten (uit het DEF-document)
-- ---------------------------------------------------------------------
create table public.trajecten (
  id   text primary key,           -- bijv. 'kader'
  naam text not null
);

create table public.modules (
  id         uuid primary key default gen_random_uuid(),
  traject_id text not null references public.trajecten (id),
  code       text not null,         -- A t/m E
  naam       text not null,
  doel       text,
  pvb        text,
  afsluiting public.afsluiting not null,
  volgorde   int not null,
  unique (traject_id, code)
);
comment on column public.modules.afsluiting is 'coach = coach rondt af (A/B); go = go van opleider (C/D); stappen = aanmelden, start-go en vaste stappen (E).';

create table public.clusters (
  id        uuid primary key default gen_random_uuid(),
  module_id uuid not null references public.modules (id) on delete cascade,
  naam      text not null,
  volgorde  int not null,
  unique (module_id, volgorde)
);

create table public.indicatoren (
  id         uuid primary key default gen_random_uuid(),
  cluster_id uuid not null references public.clusters (id) on delete cascade,
  tekst      text not null,
  volgorde   int not null,
  unique (cluster_id, volgorde)
);

-- ---------------------------------------------------------------------
-- Seizoen en planning
-- ---------------------------------------------------------------------
create table public.locaties (
  id   uuid primary key default gen_random_uuid(),
  naam text not null unique
);

create table public.activiteiten (
  id       uuid primary key default gen_random_uuid(),
  seizoen  int not null,                       -- bijv. 2027
  soort    public.activiteit_soort not null,
  naam     text not null,                      -- bijv. 'Week 3' of 'Meivakantie'
  start    date not null,
  eind     date not null,
  open_tot date not null,                      -- t/m deze dag kunnen coach en HI erbij
  unique (seizoen, naam),
  check (eind >= start and open_tot >= eind)
);

create table public.inzet (
  id            uuid primary key default gen_random_uuid(),
  activiteit_id uuid not null references public.activiteiten (id) on delete cascade,
  locatie_id    uuid not null references public.locaties (id),
  persoon_id    uuid not null references public.profielen (id) on delete cascade,
  functie       public.functie not null,
  coach_id      uuid references public.profielen (id),
  unique (activiteit_id, persoon_id),
  check (coach_id is null or coach_id <> persoon_id)
);
comment on table public.inzet is 'Wie staat bij welke activiteit op welke locatie, en wie is daar de coach. Samen de coachplanning.';
create index on public.inzet (coach_id);
create index on public.inzet (activiteit_id, locatie_id);

create table public.hi_bevoegdheden (
  profiel_id uuid not null references public.profielen (id) on delete cascade,
  seizoen    int not null,
  module_id  uuid not null references public.modules (id) on delete cascade,
  primary key (profiel_id, seizoen, module_id)
);
comment on table public.hi_bevoegdheden is 'Extra modules (C/D) die een HI dit seizoen mag begeleiden. A/B mag elke coach standaard.';

-- ---------------------------------------------------------------------
-- Voortgang
-- ---------------------------------------------------------------------
create table public.deelnames (
  id         uuid primary key default gen_random_uuid(),
  profiel_id uuid not null references public.profielen (id) on delete cascade,
  traject_id text not null references public.trajecten (id),
  gestart_op date not null default current_date,
  unique (profiel_id, traject_id)
);

create table public.clusterstand (
  deelname_id    uuid not null references public.deelnames (id) on delete cascade,
  cluster_id     uuid not null references public.clusters (id) on delete cascade,
  stand          public.stand not null default 'nog_niet',
  gewijzigd_door uuid references public.profielen (id),
  gewijzigd_op   timestamptz not null default now(),
  primary key (deelname_id, cluster_id)
);

create table public.focus (
  id              uuid primary key default gen_random_uuid(),
  inzet_id        uuid not null references public.inzet (id) on delete cascade,
  cluster_id      uuid not null references public.clusters (id),
  zelf_stand      public.stand,
  zelf_toelichting text,
  bevestigd_stand public.stand,
  bevestigd_toelichting text,
  bevestigd_door  uuid references public.profielen (id),
  bevestigd_op    timestamptz,
  aangemaakt_op   timestamptz not null default now(),
  unique (inzet_id, cluster_id)
);

create table public.logboek (
  id            uuid primary key default gen_random_uuid(),
  inzet_id      uuid not null references public.inzet (id) on delete cascade,
  cluster_id    uuid references public.clusters (id),
  datum         date not null default current_date,
  tekst         text not null check (length(tekst) between 1 and 4000),
  auteur_id     uuid not null default auth.uid() references public.profielen (id),
  aangemaakt_op timestamptz not null default now(),
  bewerkt_op    timestamptz
);

create table public.opmerkingen (
  id            uuid primary key default gen_random_uuid(),
  deelname_id   uuid not null references public.deelnames (id) on delete cascade,
  tekst         text not null check (length(tekst) between 1 and 4000),
  auteur_id     uuid not null default auth.uid() references public.profielen (id),
  aangemaakt_op timestamptz not null default now(),
  bewerkt_op    timestamptz
);

-- ---------------------------------------------------------------------
-- Afsluiten
-- ---------------------------------------------------------------------
create table public.mijlpalen (
  id               uuid primary key default gen_random_uuid(),
  deelname_id      uuid not null references public.deelnames (id) on delete cascade,
  module_id        uuid not null references public.modules (id),
  soort            public.mijlpaal_soort not null,
  toelichting      text,
  door             uuid not null references public.profielen (id),
  op               timestamptz not null default now(),
  ingetrokken_door uuid references public.profielen (id),
  ingetrokken_op   timestamptz
);
create unique index mijlpalen_een_geldige on public.mijlpalen (deelname_id, module_id) where ingetrokken_op is null;

create table public.go_aanvragen (
  id               uuid primary key default gen_random_uuid(),
  deelname_id      uuid not null references public.deelnames (id) on delete cascade,
  module_id        uuid not null references public.modules (id),
  toelichting      text,
  status           public.aanvraag_status not null default 'open',
  aangevraagd_op   timestamptz not null default now(),
  afgehandeld_door uuid references public.profielen (id)
);

create table public.b4_traject (
  deelname_id  uuid primary key references public.deelnames (id) on delete cascade,
  aangemeld_op timestamptz not null default now(),
  start_go_door uuid references public.profielen (id),
  start_go_op  timestamptz
);

create table public.b4_stappen (
  deelname_id     uuid not null references public.b4_traject (deelname_id) on delete cascade,
  stap            int not null check (stap between 1 and 4),
  afgetekend_door uuid not null references public.profielen (id),
  afgetekend_op   timestamptz not null default now(),
  primary key (deelname_id, stap)
);

-- ---------------------------------------------------------------------
-- Controle
-- ---------------------------------------------------------------------
create table public.audit_log (
  id     bigint generated always as identity primary key,
  tabel  text not null,
  actie  text not null,
  oud    jsonb,
  nieuw  jsonb,
  door   uuid,
  op     timestamptz not null default now()
);

-- =====================================================================
-- Hulpfuncties voor de rechten
-- (security definer, zodat ze niet zelf door RLS geblokkeerd worden)
-- =====================================================================
create function public.heeft_rol(r public.rol)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.rollen where profiel_id = auth.uid() and rol = r);
$$;

create function public.is_opleider()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.rollen
                 where profiel_id = auth.uid() and rol in ('opleider', 'oio'));
$$;

create function public.is_beheerder()
returns boolean language sql stable security definer set search_path = '' as $$
  select public.heeft_rol('beheerder');
$$;

-- Is de activiteit nu open (start t/m open_tot)?
create function public.activiteit_open(a uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.activiteiten
                 where id = a and current_date between start and open_tot);
$$;

-- Ben ik coach van deze inzet, en is de week open?
create function public.is_coach_van_inzet(i uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.inzet z
                 join public.activiteiten a on a.id = z.activiteit_id
                 where z.id = i and z.coach_id = auth.uid()
                   and current_date between a.start and a.open_tot);
$$;

-- Mag ik het traject van persoon p inzien?
-- Zelf, opleider/OiO, coach in een open week, of HI op dezelfde locatie in een open week.
create function public.mag_persoon_inzien(p uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select p = auth.uid()
      or public.is_opleider()
      or exists (
           select 1 from public.inzet k
           join public.activiteiten a on a.id = k.activiteit_id
           where k.persoon_id = p
             and current_date between a.start and a.open_tot
             and ( k.coach_id = auth.uid()
                   or exists (select 1 from public.inzet h
                              where h.activiteit_id = k.activiteit_id
                                and h.locatie_id = k.locatie_id
                                and h.persoon_id = auth.uid()
                                and h.functie = 'hi') ));
$$;

create function public.mag_deelname_inzien(d uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.deelnames where id = d and public.mag_persoon_inzien(profiel_id));
$$;

create function public.mag_inzet_inzien(i uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.inzet where id = i and public.mag_persoon_inzien(persoon_id));
$$;

-- Ken ik persoon p? (voor namen: collega's in dezelfde week op dezelfde locatie, mijn coach)
create function public.ken_persoon(p uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.mag_persoon_inzien(p)
      or public.is_beheerder()
      or exists (select 1 from public.inzet mijn
                 join public.inzet ander on ander.activiteit_id = mijn.activiteit_id
                                        and ander.locatie_id = mijn.locatie_id
                 where mijn.persoon_id = auth.uid() and ander.persoon_id = p)
      or exists (select 1 from public.inzet where persoon_id = auth.uid() and coach_id = p)
      or exists (select 1 from public.rollen where profiel_id = p and rol in ('opleider', 'oio'));
$$;

-- Sta ik zelf bij deze activiteit op deze locatie? (voor het teamoverzicht)
create function public.sta_ik_daar(a uuid, l uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.inzet
                 where persoon_id = auth.uid() and activiteit_id = a and locatie_id = l);
$$;

-- Mag de coach van deze inzet aan deze module werken?
-- Modules met afsluiting 'coach' (A/B) altijd; andere alleen met bevoegdheid dit seizoen.
create function public.coach_bevoegd(i uuid, m uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.modules where id = m and afsluiting = 'coach')
      or exists (select 1 from public.inzet z
                 join public.activiteiten a on a.id = z.activiteit_id
                 join public.hi_bevoegdheden b on b.profiel_id = z.coach_id
                                              and b.seizoen = a.seizoen and b.module_id = m
                 join public.modules mo on mo.id = m and mo.afsluiting = 'go'
                 where z.id = i);
$$;

-- =====================================================================
-- Rechten (RLS)
-- =====================================================================
alter table public.profielen       enable row level security;
alter table public.rollen          enable row level security;
alter table public.trajecten       enable row level security;
alter table public.modules         enable row level security;
alter table public.clusters        enable row level security;
alter table public.indicatoren     enable row level security;
alter table public.locaties        enable row level security;
alter table public.activiteiten    enable row level security;
alter table public.inzet           enable row level security;
alter table public.hi_bevoegdheden enable row level security;
alter table public.deelnames       enable row level security;
alter table public.clusterstand    enable row level security;
alter table public.focus           enable row level security;
alter table public.logboek         enable row level security;
alter table public.opmerkingen     enable row level security;
alter table public.mijlpalen       enable row level security;
alter table public.go_aanvragen    enable row level security;
alter table public.b4_traject      enable row level security;
alter table public.b4_stappen      enable row level security;
alter table public.audit_log       enable row level security;

-- Niet-ingelogd (anon) krijgt nergens toegang.
revoke all on all tables in schema public from anon;

-- Profielen en rollen
create policy profielen_lezen on public.profielen for select to authenticated
  using (public.ken_persoon(id));
create policy profielen_eigen_naam on public.profielen for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());
create policy profielen_beheer on public.profielen for all to authenticated
  using (public.is_beheerder()) with check (public.is_beheerder());

create policy rollen_lezen on public.rollen for select to authenticated
  using (profiel_id = auth.uid() or public.is_opleider() or public.is_beheerder() or public.ken_persoon(profiel_id));
create policy rollen_beheer on public.rollen for all to authenticated
  using (public.is_beheerder()) with check (public.is_beheerder());

-- Trajectinhoud: iedereen leest, beheerder wijzigt
create policy trajecten_lezen   on public.trajecten   for select to authenticated using (true);
create policy modules_lezen     on public.modules     for select to authenticated using (true);
create policy clusters_lezen    on public.clusters    for select to authenticated using (true);
create policy indicatoren_lezen on public.indicatoren for select to authenticated using (true);
create policy trajecten_beheer   on public.trajecten   for all to authenticated using (public.is_beheerder()) with check (public.is_beheerder());
create policy modules_beheer     on public.modules     for all to authenticated using (public.is_beheerder()) with check (public.is_beheerder());
create policy clusters_beheer    on public.clusters    for all to authenticated using (public.is_beheerder()) with check (public.is_beheerder());
create policy indicatoren_beheer on public.indicatoren for all to authenticated using (public.is_beheerder()) with check (public.is_beheerder());

-- Seizoen en planning: iedereen leest activiteiten/locaties, opleiders plannen
create policy locaties_lezen     on public.locaties     for select to authenticated using (true);
create policy activiteiten_lezen on public.activiteiten for select to authenticated using (true);
create policy locaties_plannen     on public.locaties     for all to authenticated using (public.is_opleider()) with check (public.is_opleider());
create policy activiteiten_plannen on public.activiteiten for all to authenticated using (public.is_opleider()) with check (public.is_opleider());

create policy inzet_lezen on public.inzet for select to authenticated
  using ( persoon_id = auth.uid()
       or coach_id = auth.uid()
       or public.is_opleider()
       or public.sta_ik_daar(activiteit_id, locatie_id) );
create policy inzet_plannen on public.inzet for all to authenticated
  using (public.is_opleider()) with check (public.is_opleider());

create policy bevoegdheden_lezen on public.hi_bevoegdheden for select to authenticated
  using (profiel_id = auth.uid() or public.is_opleider());
create policy bevoegdheden_plannen on public.hi_bevoegdheden for all to authenticated
  using (public.is_opleider()) with check (public.is_opleider());

-- Voortgang: lezen volgens mag_*_inzien, schrijven via functies hieronder
create policy deelnames_lezen on public.deelnames for select to authenticated
  using (public.mag_persoon_inzien(profiel_id));
create policy deelnames_beheer on public.deelnames for all to authenticated
  using (public.is_opleider() or public.is_beheerder())
  with check (public.is_opleider() or public.is_beheerder());

create policy clusterstand_lezen on public.clusterstand for select to authenticated
  using (public.mag_deelname_inzien(deelname_id));

create policy focus_lezen on public.focus for select to authenticated
  using (public.mag_inzet_inzien(inzet_id));

create policy logboek_lezen on public.logboek for select to authenticated
  using (public.mag_inzet_inzien(inzet_id));
create policy logboek_schrijven on public.logboek for insert to authenticated
  with check ( auteur_id = auth.uid()
           and ( (public.activiteit_open((select activiteit_id from public.inzet where id = inzet_id))
                  and ( exists (select 1 from public.inzet where id = inzet_id and persoon_id = auth.uid())
                        or public.is_coach_van_inzet(inzet_id) ))
                 or public.is_opleider() ) );
create policy logboek_eigen_corrigeren on public.logboek for update to authenticated
  using (auteur_id = auth.uid()) with check (auteur_id = auth.uid());
create policy logboek_verwijderen on public.logboek for delete to authenticated
  using (public.is_beheerder());

create policy opmerkingen_lezen on public.opmerkingen for select to authenticated
  using (public.mag_deelname_inzien(deelname_id));
create policy opmerkingen_schrijven on public.opmerkingen for insert to authenticated
  with check (auteur_id = auth.uid() and public.mag_deelname_inzien(deelname_id));
create policy opmerkingen_eigen_corrigeren on public.opmerkingen for update to authenticated
  using (auteur_id = auth.uid()) with check (auteur_id = auth.uid());
create policy opmerkingen_verwijderen on public.opmerkingen for delete to authenticated
  using (public.is_beheerder());

create policy mijlpalen_lezen on public.mijlpalen for select to authenticated
  using (public.mag_deelname_inzien(deelname_id));

create policy go_aanvragen_lezen on public.go_aanvragen for select to authenticated
  using (public.mag_deelname_inzien(deelname_id));
create policy go_aanvragen_zelf on public.go_aanvragen for insert to authenticated
  with check (status = 'open' and afgehandeld_door is null
              and exists (select 1 from public.deelnames where id = deelname_id and profiel_id = auth.uid()));
create policy go_aanvragen_afhandelen on public.go_aanvragen for update to authenticated
  using (public.is_opleider()) with check (public.is_opleider());

create policy b4_lezen on public.b4_traject for select to authenticated
  using (public.mag_deelname_inzien(deelname_id));
create policy b4_stappen_lezen on public.b4_stappen for select to authenticated
  using (public.mag_deelname_inzien(deelname_id));

create policy audit_lezen on public.audit_log for select to authenticated
  using (public.is_beheerder());

-- Kolommen die een gebruiker bij eigen correcties niet mag aanpassen
revoke update on public.logboek, public.opmerkingen from authenticated;
grant update (tekst) on public.logboek, public.opmerkingen to authenticated;
revoke update on public.profielen from authenticated;
grant update (naam) on public.profielen to authenticated;

-- =====================================================================
-- Schrijfacties via functies
-- =====================================================================

-- Focus toevoegen (kaderlid zelf of coach, open week; max. 3; coach binnen bevoegdheid)
create function public.voeg_focus_toe(p_inzet uuid, p_cluster uuid)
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

  if not public.is_opleider() then
    if not public.activiteit_open(v_inzet.activiteit_id) then
      raise exception 'Deze week is gesloten';
    end if;
    if v_inzet.persoon_id <> auth.uid() and coalesce(v_inzet.coach_id <> auth.uid(), true) then
      raise exception 'Alleen het kaderlid of de coach kiest de focus';
    end if;
    if not public.coach_bevoegd(p_inzet, v_module) then
      raise exception 'Deze module valt buiten wat de coach deze week mag begeleiden';
    end if;
  end if;

  if (select count(*) from public.focus where inzet_id = p_inzet) >= 3 then
    raise exception 'Kies maximaal drie focusclusters per week';
  end if;

  insert into public.focus (inzet_id, cluster_id) values (p_inzet, p_cluster) returning id into v_id;

  -- Cluster staat minimaal op 'mee bezig'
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

-- Focus weghalen (zolang niet bevestigd)
create function public.verwijder_focus(p_focus uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_inzet public.inzet; v_bev timestamptz;
begin
  select z.* into v_inzet from public.inzet z join public.focus f on f.inzet_id = z.id where f.id = p_focus;
  if not found then raise exception 'Onbekende focus'; end if;
  select bevestigd_op into v_bev from public.focus where id = p_focus;
  if v_bev is not null and not public.is_opleider() then
    raise exception 'Een bevestigde focus kan alleen een opleider weghalen';
  end if;
  if not public.is_opleider()
     and not (public.activiteit_open(v_inzet.activiteit_id)
              and (v_inzet.persoon_id = auth.uid() or v_inzet.coach_id = auth.uid())) then
    raise exception 'Geen rechten om deze focus weg te halen';
  end if;
  delete from public.focus where id = p_focus;
end $$;

-- Zelfbeoordeling door het kaderlid (open week, nog niet bevestigd)
create function public.zelfbeoordeling(p_focus uuid, p_stand public.stand, p_toelichting text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_inzet public.inzet;
begin
  select z.* into v_inzet from public.inzet z join public.focus f on f.inzet_id = z.id where f.id = p_focus;
  if not found then raise exception 'Onbekende focus'; end if;
  if v_inzet.persoon_id <> auth.uid() then raise exception 'Alleen het kaderlid zelf vult de zelfbeoordeling in'; end if;
  if not public.activiteit_open(v_inzet.activiteit_id) then raise exception 'Deze week is gesloten'; end if;
  if p_stand = 'nog_niet' then raise exception 'Kies mee bezig of beheerst'; end if;
  update public.focus
     set zelf_stand = p_stand, zelf_toelichting = p_toelichting
   where id = p_focus and bevestigd_op is null;
  if not found then raise exception 'Deze focus is al bevestigd'; end if;
end $$;

-- Bevestiging door de coach (of opleider); werkt de clusterstand bij
create function public.bevestig_focus(p_focus uuid, p_stand public.stand, p_toelichting text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_inzet public.inzet; v_focus public.focus; v_module uuid;
begin
  select * into v_focus from public.focus where id = p_focus;
  if not found then raise exception 'Onbekende focus'; end if;
  select * into v_inzet from public.inzet where id = v_focus.inzet_id;
  select module_id into v_module from public.clusters where id = v_focus.cluster_id;

  if not public.is_opleider() then
    if not public.is_coach_van_inzet(v_inzet.id) then
      raise exception 'Alleen de coach van deze week bevestigt';
    end if;
    if not public.coach_bevoegd(v_inzet.id, v_module) then
      raise exception 'Deze module valt buiten de bevoegdheid van de coach';
    end if;
  end if;
  if v_focus.zelf_stand is null then raise exception 'Het kaderlid heeft de zelfbeoordeling nog niet ingevuld'; end if;
  if p_stand = 'nog_niet' then raise exception 'Kies mee bezig of beheerst'; end if;

  update public.focus
     set bevestigd_stand = p_stand, bevestigd_toelichting = p_toelichting,
         bevestigd_door = auth.uid(), bevestigd_op = now()
   where id = p_focus;

  insert into public.clusterstand (deelname_id, cluster_id, stand, gewijzigd_door)
  select d.id, v_focus.cluster_id, p_stand, auth.uid()
  from public.deelnames d
  join public.modules m on m.traject_id = d.traject_id and m.id = v_module
  where d.profiel_id = v_inzet.persoon_id
  on conflict (deelname_id, cluster_id) do update
    set stand = excluded.stand, gewijzigd_door = auth.uid(), gewijzigd_op = now();
end $$;

-- Clusterstand corrigeren (alleen opleider/OiO)
create function public.corrigeer_clusterstand(p_deelname uuid, p_cluster uuid, p_stand public.stand)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_opleider() then raise exception 'Alleen een opleider corrigeert de stand'; end if;
  insert into public.clusterstand (deelname_id, cluster_id, stand, gewijzigd_door)
  values (p_deelname, p_cluster, p_stand, auth.uid())
  on conflict (deelname_id, cluster_id) do update
    set stand = excluded.stand, gewijzigd_door = auth.uid(), gewijzigd_op = now();
end $$;

-- Module afronden (A/B: coach in open week of opleider) of go geven (C/D: alleen opleider)
create function public.sluit_module_af(p_deelname uuid, p_module uuid, p_toelichting text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_mod public.modules; v_persoon uuid; v_id uuid;
begin
  select * into v_mod from public.modules where id = p_module;
  if not found then raise exception 'Onbekende module'; end if;
  select profiel_id into v_persoon from public.deelnames where id = p_deelname;
  if v_persoon is null then raise exception 'Onbekende deelname'; end if;

  if v_mod.afsluiting = 'stappen' then
    raise exception 'Deze module sluit je af via de vier stappen';
  elsif v_mod.afsluiting = 'go' then
    if not public.is_opleider() then raise exception 'De go op deze module geeft alleen een opleider of OiO'; end if;
  else
    if not public.is_opleider()
       and not exists (select 1 from public.inzet z
                       join public.activiteiten a on a.id = z.activiteit_id
                       where z.persoon_id = v_persoon and z.coach_id = auth.uid()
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

-- Mijlpaal intrekken (alleen opleider)
create function public.trek_mijlpaal_in(p_mijlpaal uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_opleider() then raise exception 'Alleen een opleider trekt een mijlpaal in'; end if;
  update public.mijlpalen set ingetrokken_door = auth.uid(), ingetrokken_op = now()
   where id = p_mijlpaal and ingetrokken_op is null;
end $$;

-- B4: aanmelden (kaderlid zelf), start-go en stappen (opleider)
create function public.meld_aan_b4()
returns void language plpgsql security definer set search_path = '' as $$
declare v_deelname uuid;
begin
  select id into v_deelname from public.deelnames where profiel_id = auth.uid() and traject_id = 'kader';
  if v_deelname is null then raise exception 'Je hebt geen kadertraject'; end if;
  insert into public.b4_traject (deelname_id) values (v_deelname) on conflict do nothing;
end $$;

create function public.geef_b4_startgo(p_deelname uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_opleider() then raise exception 'De start-go geeft alleen een opleider of OiO'; end if;
  update public.b4_traject set start_go_door = auth.uid(), start_go_op = now()
   where deelname_id = p_deelname and start_go_op is null;
  if not found then raise exception 'Geen open aanmelding voor B4'; end if;
end $$;

create function public.teken_b4_stap(p_deelname uuid, p_stap int)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_opleider() then raise exception 'Stappen tekent alleen een opleider of OiO af'; end if;
  if not exists (select 1 from public.b4_traject where deelname_id = p_deelname and start_go_op is not null) then
    raise exception 'Eerst een start-go van de opleiders';
  end if;
  if p_stap > 1 and not exists (select 1 from public.b4_stappen where deelname_id = p_deelname and stap = p_stap - 1) then
    raise exception 'De stappen gaan in vaste volgorde';
  end if;
  insert into public.b4_stappen (deelname_id, stap, afgetekend_door) values (p_deelname, p_stap, auth.uid());
end $$;

-- Alleen ingelogde gebruikers mogen de functies aanroepen
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated;

-- =====================================================================
-- Automatisch: profiel bij nieuw account, 'bewerkt'-tijd, audit_log
-- =====================================================================
create function public.nieuw_account()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profielen (id, naam)
  values (new.id, coalesce(nullif(new.raw_user_meta_data ->> 'naam', ''), split_part(new.email, '@', 1)));
  return new;
end $$;
create trigger bij_nieuw_account after insert on auth.users
  for each row execute function public.nieuw_account();

create function public.zet_bewerkt()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.tekst is distinct from old.tekst then new.bewerkt_op := now(); end if;
  return new;
end $$;
create trigger bewerkt before update on public.logboek     for each row execute function public.zet_bewerkt();
create trigger bewerkt before update on public.opmerkingen for each row execute function public.zet_bewerkt();

create function public.audit()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.audit_log (tabel, actie, oud, nieuw, door)
  values (tg_table_name, lower(tg_op),
          case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end,
          case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end,
          auth.uid());
  return coalesce(new, old);
end $$;

do $$
declare t text;
begin
  foreach t in array array['rollen', 'inzet', 'hi_bevoegdheden', 'deelnames', 'clusterstand', 'focus',
                           'logboek', 'opmerkingen', 'mijlpalen', 'go_aanvragen', 'b4_traject', 'b4_stappen']
  loop
    execute format('create trigger audit after insert or update or delete on public.%I
                    for each row execute function public.audit()', t);
  end loop;
end $$;

revoke execute on function public.nieuw_account(), public.zet_bewerkt(), public.audit() from authenticated;
