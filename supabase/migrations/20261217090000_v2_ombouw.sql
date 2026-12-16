-- =====================================================================
-- Datamodel v2 (besluiten Tobias 16 december 2026, feedbackronde opleiders)
--
-- Kern: alles hangt aan het traject (deelname) plus een datum, niet meer aan
-- de inzet (week + coach). Rechten volgen uit iemands functies, opgeteld.
--
-- Weg:   inzet (coachplanning, rooster), hi_bevoegdheden, focus, logboek,
--        opmerkingen (opgegaan in registraties), locaties, open_tot,
--        cwo5_aftekenaars (lijst "mag aftekenen"), aanmelden voor B4.
-- Nieuw: registraties (gesprek/opmerking met datum en activiteitenlabel),
--        voortgang (elke wijziging van een clusterstand), bevestiging van de
--        clusterstand, rechten per functie, module_status (één bron),
--        tijdlijn met filters, deelname_info ("laatst begeleid door"),
--        begeleidingsoverzicht (alleen opleiders).
-- Er stonden alleen testgegevens in; die gaan mee waar dat kan.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Nieuwe keuzelijsten en tabellen
-- ---------------------------------------------------------------------
create type public.registratie_soort as enum ('gesprek', 'opmerking');
create type public.gesprek_label as enum ('begin', 'tussen', 'eind', 'overig');

create table public.registraties (
  id            uuid primary key default gen_random_uuid(),
  deelname_id   uuid not null references public.deelnames (id) on delete cascade,
  soort         public.registratie_soort not null default 'opmerking',
  label         public.gesprek_label,
  datum         date not null default current_date,
  activiteit_id uuid references public.activiteiten (id) on delete set null,
  tekst         text not null check (length(tekst) between 1 and 4000),
  auteur_id     uuid not null default auth.uid() references public.profielen (id),
  aangemaakt_op timestamptz not null default now(),
  bewerkt_op    timestamptz,
  check (label is null or soort = 'gesprek')
);
comment on table public.registraties is 'Gesprekken en opmerkingen bij een traject. De datum is wanneer het gebeurde (aan te passen); het activiteitenlabel volgt uit de datum.';
create index on public.registraties (deelname_id, datum);
create index on public.registraties (auteur_id);

create table public.voortgang (
  id            uuid primary key default gen_random_uuid(),
  deelname_id   uuid not null references public.deelnames (id) on delete cascade,
  cluster_id    uuid not null references public.clusters (id) on delete cascade,
  van           public.stand,
  naar          public.stand not null,
  bevestigd     boolean not null,              -- gezet of bevestigd door een begeleider
  toelichting   text,
  datum         date not null default current_date,
  activiteit_id uuid references public.activiteiten (id) on delete set null,
  door          uuid not null references public.profielen (id),
  op            timestamptz not null default now()
);
comment on table public.voortgang is 'Elke wijziging of bevestiging van een clusterstand. Hieruit komt de voortgang op de tijdlijn.';
create index on public.voortgang (deelname_id, cluster_id, op);

alter table public.clusterstand
  add column bevestigd_door        uuid references public.profielen (id),
  add column bevestigd_op          timestamptz,
  add column bevestigd_toelichting text;

-- Bestaande standen (testgegevens) gelden als bevestigd
update public.clusterstand set bevestigd_door = gewijzigd_door, bevestigd_op = gewijzigd_op
 where gewijzigd_door is null
    or gewijzigd_door <> (select profiel_id from public.deelnames d where d.id = deelname_id);

-- ---------------------------------------------------------------------
-- 2. Bestaande opmerkingen en logboekregels naar registraties
-- ---------------------------------------------------------------------
insert into public.registraties (deelname_id, soort, datum, tekst, auteur_id, aangemaakt_op, bewerkt_op)
select deelname_id, 'opmerking', aangemaakt_op::date, tekst, auteur_id, aangemaakt_op, bewerkt_op
from public.opmerkingen;

insert into public.registraties (deelname_id, soort, datum, activiteit_id, tekst, auteur_id, aangemaakt_op, bewerkt_op)
select d.id, 'gesprek', l.datum, z.activiteit_id, l.tekst, l.auteur_id, l.aangemaakt_op, l.bewerkt_op
from public.logboek l
join public.inzet z on z.id = l.inzet_id
join public.deelnames d on d.profiel_id = z.persoon_id
                       and d.traject_id = case z.functie when 'tio' then 'trainer' else 'kader' end
where z.functie in ('kader', 'tio');

-- ---------------------------------------------------------------------
-- 3. Weg met wat vervalt
-- ---------------------------------------------------------------------
drop table public.focus, public.logboek, public.opmerkingen, public.hi_bevoegdheden,
           public.inzet, public.cwo5_aftekenaars, public.locaties cascade;

drop function if exists public.tijdlijn(uuid);
drop function if exists public.importeer_rooster(int, jsonb);
drop function if exists public.voeg_focus_toe(uuid, uuid);
drop function if exists public.verwijder_focus(uuid);
drop function if exists public.zelfbeoordeling(uuid, public.stand, text);
drop function if exists public.bevestig_focus(uuid, public.stand, text);
drop function if exists public.corrigeer_clusterstand(uuid, uuid, public.stand);
drop function if exists public.bevoegde_modules(uuid);
drop function if exists public.modules_van_coach(uuid);
drop function if exists public.coach_bevoegd(uuid, uuid);
drop function if exists public.module_past(uuid, uuid);
drop function if exists public.mag_inzet_inzien(uuid);
drop function if exists public.is_coach_van_inzet(uuid);
drop function if exists public.sta_ik_daar(uuid, uuid);
drop function if exists public.activiteit_open(uuid);
drop function if exists public.traject_van_functie(public.functie);
drop function if exists public.functie_van_traject(text);
drop function if exists public.zet_aftekenaar(uuid, uuid, boolean);
drop function if exists public.open_cwo5_logboek(uuid);
drop function if exists public.teken_dagdeel_af(uuid);
drop function if exists public.meld_aan_b4();
drop function if exists public.geef_b4_startgo(uuid);
drop type public.kaderfunctie;
drop type public.functie;

alter table public.activiteiten drop column open_tot;

-- B4: geen aanmelding meer, alleen een vrijgave door de opleider
delete from public.b4_traject where start_go_op is null;
alter table public.b4_traject drop column aangemeld_op;
alter table public.b4_traject rename column start_go_door to vrijgegeven_door;
alter table public.b4_traject rename column start_go_op to vrijgegeven_op;
alter table public.b4_traject rename constraint b4_traject_start_go_door_fkey to b4_traject_vrijgegeven_door_fkey;
alter table public.b4_traject alter column vrijgegeven_door set not null,
                              alter column vrijgegeven_op set not null,
                              alter column vrijgegeven_op set default now();
comment on table public.b4_traject is 'Module E (Beoordelaar 4) is vrijgegeven door een opleider. Daarna de vier stappen.';

-- CWO C (voorheen CWO V): verantwoordelijk opleider optioneel, opmerking bij aftekenen
alter table public.cwo5_logboeken alter column opleider_id drop not null;
alter table public.cwo5_dagdelen add column opmerking_aftekenen text;
comment on table public.cwo5_logboeken is 'CWO C-logboek (doortrainen, voorheen CWO V), één per persoon. Geen pasnummer, geboortedatum of geboorteplaats.';

-- ---------------------------------------------------------------------
-- 4. Rechten per functie
-- ---------------------------------------------------------------------
-- Mag ik traject t van persoon p inzien? Zelf, opleider/OiO,
-- elke HI bij het kadertraject, elke trainer bij het trainerstraject.
create or replace function public.mag_inzien(p uuid, t text)
returns boolean language sql stable security definer set search_path = '' as $$
  select p = auth.uid()
      or public.is_opleider()
      or (t = 'kader'   and public.heeft_rol('hi'))
      or (t = 'trainer' and public.heeft_rol('trainer'));
$$;

-- Ben ik begeleider bij dit traject (dus niet de deelnemer zelf)?
create function public.is_begeleider(d uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.deelnames
                 where id = d and profiel_id <> auth.uid()
                   and ( public.is_opleider()
                         or (traject_id = 'kader'   and public.heeft_rol('hi'))
                         or (traject_id = 'trainer' and public.heeft_rol('trainer')) ));
$$;

create or replace function public.mag_persoon_inzien(p uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select p = auth.uid() or public.is_opleider()
      or exists (select 1 from public.deelnames where profiel_id = p and public.mag_inzien(p, traject_id));
$$;

create or replace function public.mag_logboek_inzien(l uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_opleider()
      or public.heeft_rol('trainer')
      or exists (select 1 from public.cwo5_logboeken where id = l and profiel_id = auth.uid());
$$;

-- Namen: stafleden (HI, trainer, opleider, OiO) kent iedereen; deelnemers alleen wie hun traject of logboek mag zien.
create or replace function public.ken_persoon(p uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.mag_persoon_inzien(p)
      or public.is_beheerder()
      or exists (select 1 from public.rollen where profiel_id = p and rol in ('hi', 'trainer', 'opleider', 'oio'))
      or exists (select 1 from public.cwo5_logboeken where profiel_id = p and public.mag_logboek_inzien(id));
$$;

-- Functies toekennen: opleiders geven kaderlid, HI, TiO en trainer; beheerders alles.
create policy rollen_opleider_toevoegen on public.rollen for insert to authenticated
  with check (public.is_opleider() and rol in ('kaderlid', 'hi', 'tio', 'trainer'));
create policy rollen_opleider_weghalen on public.rollen for delete to authenticated
  using (public.is_opleider() and rol in ('kaderlid', 'hi', 'tio', 'trainer'));

-- Wie kaderlid of TiO wordt, krijgt meteen het bijbehorende traject (geen dubbele administratie)
create function public.traject_bij_functie()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.rol = 'kaderlid' then
    insert into public.deelnames (profiel_id, traject_id) values (new.profiel_id, 'kader') on conflict do nothing;
  elsif new.rol = 'tio' then
    insert into public.deelnames (profiel_id, traject_id) values (new.profiel_id, 'trainer') on conflict do nothing;
  end if;
  return new;
end $$;
create trigger traject_bij_functie after insert on public.rollen
  for each row execute function public.traject_bij_functie();

-- ---------------------------------------------------------------------
-- 5. Activiteitenlabel op datum
-- ---------------------------------------------------------------------
-- De activiteit op een datum, alleen als er precies één is
create function public.activiteit_bij(p_datum date)
returns uuid language sql stable security definer set search_path = '' as $$
  select case when count(*) = 1 then min(id::text)::uuid end
  from public.activiteiten where p_datum between start and eind;
$$;

create function public.zet_activiteit()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.datum > current_date + 1 then raise exception 'De datum ligt in de toekomst'; end if;
  if tg_op = 'UPDATE' and new.datum is distinct from old.datum and new.activiteit_id is not distinct from old.activiteit_id then
    new.activiteit_id := null;
  end if;
  if new.activiteit_id is null then
    new.activiteit_id := public.activiteit_bij(new.datum);
  elsif not exists (select 1 from public.activiteiten where id = new.activiteit_id and new.datum between start and eind) then
    raise exception 'De datum valt niet binnen deze activiteit';
  end if;
  return new;
end $$;
create trigger activiteit before insert or update on public.registraties
  for each row execute function public.zet_activiteit();
create trigger activiteit before insert on public.voortgang
  for each row execute function public.zet_activiteit();

create trigger bewerkt before update on public.registraties for each row execute function public.zet_bewerkt();

-- ---------------------------------------------------------------------
-- 6. RLS op de nieuwe tabellen
-- ---------------------------------------------------------------------
alter table public.registraties enable row level security;
alter table public.voortgang    enable row level security;

create policy registraties_lezen on public.registraties for select to authenticated
  using (public.mag_deelname_inzien(deelname_id));
create policy registraties_schrijven on public.registraties for insert to authenticated
  with check (auteur_id = auth.uid() and public.mag_deelname_inzien(deelname_id));
create policy registraties_eigen_corrigeren on public.registraties for update to authenticated
  using (auteur_id = auth.uid()) with check (auteur_id = auth.uid() and public.mag_deelname_inzien(deelname_id));
create policy registraties_eigen_weghalen on public.registraties for delete to authenticated
  using (auteur_id = auth.uid() or public.is_beheerder());

create policy voortgang_lezen on public.voortgang for select to authenticated
  using (public.mag_deelname_inzien(deelname_id));

grant select, insert, delete on public.registraties to authenticated;
grant update (soort, label, datum, activiteit_id, tekst) on public.registraties to authenticated;
grant select on public.voortgang to authenticated;
revoke all on public.registraties, public.voortgang from anon;

-- Clusterstand en B4 schrijf je alleen via de functies hieronder
revoke insert, update, delete on public.clusterstand, public.b4_traject, public.b4_stappen, public.mijlpalen from authenticated;

-- ---------------------------------------------------------------------
-- 7. Clusterstand zetten en bevestigen
-- ---------------------------------------------------------------------
-- De deelnemer zet de stand zelf (niet bevestigd). Een begeleider (HI, trainer, opleider) zet of
-- bevestigt; dan is hij meteen bevestigd. Bij "beheerst" (of terug vanaf "beheerst") schrijft een
-- begeleider een korte opmerking waarom. Meerdere clusters tegelijk kan, met één opmerking.
create function public.zet_stand(p_deelname uuid, p_clusters uuid[], p_stand public.stand,
                                 p_toelichting text default null, p_datum date default current_date)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_d public.deelnames;
  v_beg boolean;
  v_c uuid;
  v_oud public.stand;
  v_bev timestamptz;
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

  foreach v_c in array p_clusters loop
    v_oud := null; v_bev := null;
    select stand, bevestigd_op into v_oud, v_bev from public.clusterstand where deelname_id = p_deelname and cluster_id = v_c;
    -- Niets te doen: dezelfde stand, en (voor een begeleider) al bevestigd
    if v_oud is not distinct from p_stand and (not v_beg or v_bev is not null) then continue; end if;
    if v_beg and v_tl is null and (p_stand = 'beheerst' or v_oud = 'beheerst') then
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

    insert into public.voortgang (deelname_id, cluster_id, van, naar, bevestigd, toelichting, datum, door)
    values (p_deelname, v_c, v_oud, p_stand, v_beg, v_tl, p_datum, auth.uid());
  end loop;
end $$;

-- Een begeleider bevestigt de stand die de deelnemer zette (zonder te wijzigen)
create function public.bevestig_stand(p_deelname uuid, p_clusters uuid[], p_toelichting text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_c uuid; v_s public.clusterstand; v_tl text := nullif(trim(p_toelichting), '');
begin
  if not public.is_begeleider(p_deelname) then raise exception 'Alleen een begeleider bevestigt'; end if;
  foreach v_c in array p_clusters loop
    select * into v_s from public.clusterstand where deelname_id = p_deelname and cluster_id = v_c;
    if not found or v_s.bevestigd_op is not null then continue; end if;
    if v_s.stand = 'beheerst' and v_tl is null then raise exception 'Schrijf bij "beheerst" een korte opmerking waarom'; end if;
    update public.clusterstand
       set bevestigd_door = auth.uid(), bevestigd_op = now(), bevestigd_toelichting = v_tl
     where deelname_id = p_deelname and cluster_id = v_c;
    insert into public.voortgang (deelname_id, cluster_id, van, naar, bevestigd, toelichting, door)
    values (p_deelname, v_c, v_s.stand, v_s.stand, true, v_tl, auth.uid());
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- 8. Afronden, go, akkoord en intrekken
-- ---------------------------------------------------------------------
create or replace function public.sluit_module_af(p_deelname uuid, p_module uuid, p_toelichting text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_mod public.modules; v_d public.deelnames; v_id uuid;
begin
  select * into v_mod from public.modules where id = p_module;
  if not found then raise exception 'Onbekende module'; end if;
  select * into v_d from public.deelnames where id = p_deelname;
  if not found then raise exception 'Onbekende deelname'; end if;
  if v_mod.traject_id <> v_d.traject_id then raise exception 'Deze module hoort niet bij dit traject'; end if;
  if exists (select 1 from public.mijlpalen where deelname_id = p_deelname and module_id = p_module and ingetrokken_op is null) then
    raise exception 'Deze module is al afgerond';
  end if;

  if v_mod.afsluiting = 'stappen' then
    raise exception 'Deze module sluit je af via de vier stappen';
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

  insert into public.mijlpalen (deelname_id, module_id, soort, toelichting, door)
  values (p_deelname, p_module, case when v_mod.afsluiting = 'go' then 'go' else 'afgerond' end::public.mijlpaal_soort,
          nullif(trim(p_toelichting), ''), auth.uid())
  returning id into v_id;

  update public.go_aanvragen set status = 'afgehandeld', afgehandeld_door = auth.uid()
   where deelname_id = p_deelname and module_id = p_module and status <> 'afgehandeld';
  return v_id;
end $$;

-- Intrekken: een opleider, of wie de mijlpaal zelf gaf
create or replace function public.trek_mijlpaal_in(p_mijlpaal uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_opleider()
     and not exists (select 1 from public.mijlpalen where id = p_mijlpaal and door = auth.uid()) then
    raise exception 'Alleen een opleider, of wie de afronding gaf, trekt een mijlpaal in';
  end if;
  update public.mijlpalen set ingetrokken_door = auth.uid(), ingetrokken_op = now()
   where id = p_mijlpaal and ingetrokken_op is null;
  if not found then raise exception 'Deze mijlpaal is al ingetrokken'; end if;
end $$;

-- ---------------------------------------------------------------------
-- 9. Module E (Beoordelaar 4): vrijgave door de opleider, vier stappen
-- ---------------------------------------------------------------------
create function public.geef_b4_vrij(p_deelname uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_opleider() then raise exception 'Module E geeft alleen een opleider of OiO vrij'; end if;
  if not exists (select 1 from public.deelnames where id = p_deelname and traject_id = 'kader') then
    raise exception 'Module E hoort bij het kadertraject';
  end if;
  insert into public.b4_traject (deelname_id, vrijgegeven_door) values (p_deelname, auth.uid());
exception when unique_violation then
  raise exception 'Module E is al vrijgegeven';
end $$;

create function public.trek_b4_vrijgave_in(p_deelname uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_opleider() then raise exception 'Alleen een opleider of OiO trekt de vrijgave in'; end if;
  if exists (select 1 from public.b4_stappen where deelname_id = p_deelname) then
    raise exception 'Draai eerst de afgetekende stappen terug';
  end if;
  delete from public.b4_traject where deelname_id = p_deelname;
end $$;

create or replace function public.teken_b4_stap(p_deelname uuid, p_stap int)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_opleider() then raise exception 'Stappen tekent alleen een opleider of OiO af'; end if;
  if not exists (select 1 from public.b4_traject where deelname_id = p_deelname) then
    raise exception 'Module E is nog niet vrijgegeven';
  end if;
  if p_stap > 1 and not exists (select 1 from public.b4_stappen where deelname_id = p_deelname and stap = p_stap - 1) then
    raise exception 'De stappen gaan in vaste volgorde';
  end if;
  insert into public.b4_stappen (deelname_id, stap, afgetekend_door) values (p_deelname, p_stap, auth.uid());
end $$;

-- Laatste stap terugdraaien (zolang module E niet is afgerond)
create function public.trek_b4_stap_in(p_deelname uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_opleider() then raise exception 'Alleen een opleider of OiO draait een stap terug'; end if;
  if exists (select 1 from public.mijlpalen mp join public.modules m on m.id = mp.module_id
             where mp.deelname_id = p_deelname and m.afsluiting = 'stappen' and mp.ingetrokken_op is null) then
    raise exception 'Trek eerst de afronding van module E in';
  end if;
  delete from public.b4_stappen
   where deelname_id = p_deelname and stap = (select max(stap) from public.b4_stappen where deelname_id = p_deelname);
end $$;

-- ---------------------------------------------------------------------
-- 10. Eén bron voor de modulestatus
-- ---------------------------------------------------------------------
-- Per module: status, tellers, percentage (afgerond = altijd 100) en welke acties jij nu hebt.
-- Zonder deelname: voor alle trajecten die jij mag zien (voor het overzicht).
create function public.module_status(p_deelname uuid default null)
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
           case when x.mijlpaal_id is null and x.afsluiting = 'go' and x.zelf and not x.gevraagd then 'go_aanvragen' end,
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
-- 11. Tijdlijn, "laatst begeleid door" en het begeleidingsoverzicht
-- ---------------------------------------------------------------------
-- Rol achter een naam: in het kadertraject eerst HI, in het trainerstraject eerst trainer
create or replace function public.rol_label(p uuid, p_eigenaar uuid, p_traject text)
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

create function public.tijdlijn(p_deelname uuid, p_soort text default null, p_activiteit uuid default null,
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
                when mp.soort = 'go' then 'Go gegeven op module ' || mo.code || coalesce(' (' || mo.pvb || ')', '') || '.'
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

-- Per traject: wie begeleidde het laatst (anders dan de deelnemer), wanneer was er iets,
-- en hoeveel clusters wachten op bevestiging. Zonder deelname: alle trajecten die jij mag zien.
create function public.deelname_info(p_deelname uuid default null)
returns table (deelname_id uuid, laatst_door text, laatst_functie text, laatst_op date, laatste_activiteit date,
               niet_bevestigd int, go_gevraagd int)
language sql stable security definer set search_path = '' as $$
  with d as (
    select id, profiel_id, traject_id from public.deelnames dn
    where (p_deelname is null or dn.id = p_deelname) and public.mag_inzien(dn.profiel_id, dn.traject_id)
  ),
  ev as (
    select r.deelname_id, r.auteur_id as door, r.datum from public.registraties r join d on d.id = r.deelname_id
    union all
    select v.deelname_id, v.door, v.datum from public.voortgang v join d on d.id = v.deelname_id
    union all
    select mp.deelname_id, mp.door, mp.op::date from public.mijlpalen mp join d on d.id = mp.deelname_id
  )
  select d.id, p.naam, public.rol_label(l.door, d.profiel_id, d.traject_id), l.datum,
         (select max(e.datum) from ev e where e.deelname_id = d.id),
         (select count(*) from public.clusterstand cs where cs.deelname_id = d.id and cs.stand <> 'nog_niet' and cs.bevestigd_op is null)::int,
         (select count(*) from public.go_aanvragen g where g.deelname_id = d.id and g.status = 'open')::int
  from d
  left join lateral (select e.door, e.datum from ev e where e.deelname_id = d.id and e.door <> d.profiel_id
                     order by e.datum desc limit 1) l on true
  left join public.profielen p on p.id = l.door;
$$;

-- Alleen opleiders: alles wat er geregistreerd is, van iedereen, in één lijst
create function public.begeleidingsoverzicht(p_van date default null, p_tot date default null, p_auteur uuid default null,
                                             p_persoon uuid default null, p_traject text default null, p_activiteit uuid default null)
returns table (op timestamptz, datum date, auteur_id uuid, auteur text, persoon_id uuid, persoon text, traject text,
               deelname_id uuid, activiteit text, soort text, tekst text)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if not public.is_opleider() then raise exception 'Dit overzicht is alleen voor opleiders'; end if;
  return query
  with ev as (
    select r.aangemaakt_op as op, r.datum, r.auteur_id as door, d.profiel_id as persoon, d.traject_id as traject,
           d.id as deelname, r.activiteit_id as act, r.soort::text || coalesce(' (' || r.label::text || ')', '') as soort, r.tekst
    from public.registraties r join public.deelnames d on d.id = r.deelname_id
    union all
    select v.op, v.datum, v.door, d.profiel_id, d.traject_id, d.id, v.activiteit_id, 'voortgang',
           m.code || ' · ' || c.naam || ': ' || replace(v.naar::text, '_', ' ') || case when v.bevestigd then ' (bevestigd)' else '' end
           || coalesce('. ' || v.toelichting, '')
    from public.voortgang v join public.deelnames d on d.id = v.deelname_id
    join public.clusters c on c.id = v.cluster_id join public.modules m on m.id = c.module_id
    union all
    select mp.op, mp.op::date, mp.door, d.profiel_id, d.traject_id, d.id, public.activiteit_bij(mp.op::date),
           case when mp.soort = 'go' then 'go' else 'afronding' end, 'Module ' || m.code || coalesce('. ' || mp.toelichting, '')
    from public.mijlpalen mp join public.deelnames d on d.id = mp.deelname_id join public.modules m on m.id = mp.module_id
    union all
    select dd.afgetekend_op, dd.datum, dd.afgetekend_door, l.profiel_id, 'cwo', null::uuid, public.activiteit_bij(dd.datum),
           'dagdeel afgetekend', dd.leervraag || coalesce('. ' || dd.opmerking_aftekenen, '')
    from public.cwo5_dagdelen dd join public.cwo5_logboeken l on l.id = dd.logboek_id
    where dd.afgetekend_op is not null
  )
  select e.op, e.datum, e.door, a.naam, e.persoon, p.naam, e.traject, e.deelname, ac.naam, e.soort, e.tekst
  from ev e
  left join public.profielen a on a.id = e.door
  left join public.profielen p on p.id = e.persoon
  left join public.activiteiten ac on ac.id = e.act
  where e.door <> e.persoon
    and (p_van is null or e.datum >= p_van)
    and (p_tot is null or e.datum <= p_tot)
    and (p_auteur is null or e.door = p_auteur)
    and (p_persoon is null or e.persoon = p_persoon)
    and (p_traject is null or e.traject = p_traject)
    and (p_activiteit is null or e.act = p_activiteit)
  order by e.datum desc, e.op desc
  limit 500;
end $$;

-- ---------------------------------------------------------------------
-- 12. CWO C-logboek (voorheen CWO V)
-- ---------------------------------------------------------------------
-- Openen: de deelnemer zelf, of een trainer of opleider voor een zeiler. Opleider is optioneel.
create function public.open_cwo5_logboek(p_profiel uuid default null, p_opleider uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_p uuid := coalesce(p_profiel, auth.uid()); v_id uuid;
begin
  if auth.uid() is null then raise exception 'Log eerst in'; end if;
  if v_p <> auth.uid() and not (public.is_opleider() or public.heeft_rol('trainer')) then
    raise exception 'Alleen de zeiler zelf, een trainer of een opleider opent een logboek';
  end if;
  if p_opleider is not null and not exists (select 1 from public.rollen where profiel_id = p_opleider and rol in ('opleider', 'oio')) then
    raise exception 'Kies een opleider of OiO als verantwoordelijk opleider';
  end if;
  insert into public.cwo5_logboeken (profiel_id, opleider_id) values (v_p, p_opleider) returning id into v_id;
  return v_id;
exception when unique_violation then
  raise exception 'Er is al een CWO C-logboek voor deze persoon';
end $$;

create or replace function public.zet_cwo5_opleider(p_logboek uuid, p_opleider uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_opleider() then raise exception 'Alleen een opleider wijzigt de verantwoordelijk opleider'; end if;
  if p_opleider is not null and not exists (select 1 from public.rollen where profiel_id = p_opleider and rol in ('opleider', 'oio')) then
    raise exception 'Kies een opleider of OiO';
  end if;
  update public.cwo5_logboeken set opleider_id = p_opleider where id = p_logboek;
end $$;

-- Dagdeel toevoegen of wijzigen. De zeiler kiest de trainer die het gaf.
-- Voert een trainer of opleider een dagdeel in met zichzelf als trainer, dan is het meteen afgetekend.
create or replace function public.bewaar_dagdeel(p_logboek uuid, p_dagdeel uuid, p_datum date, p_moment text, p_leervraag text, p_trainer uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_l public.cwo5_logboeken; v_id uuid; v_zelf boolean; v_op boolean := public.is_opleider();
begin
  select * into v_l from public.cwo5_logboeken where id = p_logboek;
  if not found then raise exception 'Onbekend logboek'; end if;
  v_zelf := v_l.profiel_id = auth.uid();
  if not (v_zelf or v_op or (public.heeft_rol('trainer') and p_trainer = auth.uid())) then
    raise exception 'Alleen de zeiler, een opleider of de trainer van het dagdeel vult een dagdeel in';
  end if;
  if v_l.intern_akkoord_op is not null then raise exception 'De 36 uur intern zijn al akkoord'; end if;
  if p_trainer = v_l.profiel_id then raise exception 'Je kunt niet je eigen dagdelen aftekenen'; end if;
  if not exists (select 1 from public.rollen where profiel_id = p_trainer and rol in ('trainer', 'opleider', 'oio')) then
    raise exception 'Kies een trainer of opleider';
  end if;
  if p_datum > current_date + 1 then raise exception 'De datum ligt in de toekomst'; end if;
  if coalesce(trim(p_leervraag), '') = '' then raise exception 'Vul de leervraag in'; end if;

  if p_dagdeel is null then
    if (select count(*) from public.cwo5_dagdelen where logboek_id = p_logboek) >= 12 then
      raise exception 'Deel 1 heeft twaalf dagdelen van drie uur';
    end if;
    insert into public.cwo5_dagdelen (logboek_id, datum, moment, leervraag, trainer_id, afgetekend_door, afgetekend_op)
    values (p_logboek, p_datum, nullif(trim(p_moment), ''), trim(p_leervraag), p_trainer,
            case when p_trainer = auth.uid() and not v_zelf then auth.uid() end,
            case when p_trainer = auth.uid() and not v_zelf then now() end)
    returning id into v_id;
  else
    if not (v_zelf or v_op) then raise exception 'Alleen de zeiler of een opleider wijzigt een dagdeel'; end if;
    update public.cwo5_dagdelen
       set datum = p_datum, moment = nullif(trim(p_moment), ''), leervraag = trim(p_leervraag), trainer_id = p_trainer, bewerkt_op = now()
     where id = p_dagdeel and logboek_id = p_logboek and afgetekend_op is null
    returning id into v_id;
    if v_id is null then raise exception 'Een afgetekend dagdeel kun je niet meer wijzigen'; end if;
  end if;
  return v_id;
end $$;

-- Aftekenen (met opmerking): de trainer van dit dagdeel, of een opleider
create function public.teken_dagdeel_af(p_dagdeel uuid, p_opmerking text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_d public.cwo5_dagdelen;
begin
  select * into v_d from public.cwo5_dagdelen where id = p_dagdeel;
  if not found then raise exception 'Onbekend dagdeel'; end if;
  if v_d.afgetekend_op is not null then raise exception 'Dit dagdeel is al afgetekend'; end if;
  if not public.is_opleider() and v_d.trainer_id <> auth.uid() then
    raise exception 'Alleen de trainer van dit dagdeel of een opleider tekent af';
  end if;
  update public.cwo5_dagdelen
     set afgetekend_door = auth.uid(), afgetekend_op = now(), opmerking_aftekenen = nullif(trim(p_opmerking), '')
   where id = p_dagdeel;
end $$;

-- Aftekening terugdraaien: de trainer van dit dagdeel, of een opleider (zolang intern niet akkoord is)
create function public.trek_aftekening_in(p_dagdeel uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_d public.cwo5_dagdelen;
begin
  select * into v_d from public.cwo5_dagdelen where id = p_dagdeel;
  if not found or v_d.afgetekend_op is null then raise exception 'Dit dagdeel is niet afgetekend'; end if;
  if not public.is_opleider() and v_d.trainer_id <> auth.uid() then
    raise exception 'Alleen de trainer van dit dagdeel of een opleider draait de aftekening terug';
  end if;
  if exists (select 1 from public.cwo5_logboeken where id = v_d.logboek_id and intern_akkoord_op is not null) then
    raise exception 'De 36 uur intern zijn al akkoord';
  end if;
  update public.cwo5_dagdelen set afgetekend_door = null, afgetekend_op = null, opmerking_aftekenen = null where id = p_dagdeel;
end $$;

-- Tijdlijn van het logboek, nu met "CWO C"
create or replace function public.cwo5_tijdlijn(p_logboek uuid)
returns table (op timestamptz, soort text, wie text, tekst text, mijlpaal boolean, bewerkt boolean, opmerking_id uuid, eigen boolean)
language sql stable security definer set search_path = '' as $$
  with l as (select * from public.cwo5_logboeken where id = p_logboek and public.mag_logboek_inzien(id)),
  regels as (
    select l.geopend_op as op, 'cwo5' as soort, l.profiel_id as door, 'CWO C-logboek geopend.' as tekst, false as mijlpaal from l
    union all
    select d.afgetekend_op, 'cwo5', d.afgetekend_door,
           'CWO C-logboek: dagdeel van ' || to_char(d.datum, 'DD-MM-YYYY') || ' afgetekend ('
           || 3 * row_number() over (order by d.afgetekend_op) || '/36 uur).' || coalesce(' ' || d.opmerking_aftekenen, ''), false
    from public.cwo5_dagdelen d join l on l.id = d.logboek_id where d.afgetekend_op is not null
    union all
    select l.intern_akkoord_op, 'cwo5', l.intern_akkoord_door, 'Akkoord op 36 uur interne training (CWO C).', true from l where l.intern_akkoord_op is not null
    union all
    select e.geregistreerd_op, 'cwo5', e.geregistreerd_door,
           'Externe training ' || e.data || ': ' || case e.uitkomst when 'boven_niveau' then 'afgetekend, gemiddeld boven niveau IV.' else 'niet afgetekend.' end, e.uitkomst = 'boven_niveau'
    from public.cwo5_extern e join l on l.id = e.logboek_id
    union all
    select l.verstuurd_op, 'cwo5', l.verstuurd_door, 'CWO C-logboek met verslag verstuurd naar het CWO.', true from l where l.verstuurd_op is not null
    union all
    select l.diploma_op, 'cwo5', l.diploma_door, 'CWO C-diploma geregistreerd.', true from l where l.diploma_op is not null
  )
  select r.op, r.soort,
         coalesce(p.naam, 'Onbekend') || coalesce(nullif(' · ' || public.rol_label(r.door, l.profiel_id, 'cwo5'), ' · '), ''),
         r.tekst, r.mijlpaal, false, null::uuid, r.door = auth.uid()
  from regels r cross join l left join public.profielen p on p.id = r.door
  order by r.op desc;
$$;

-- Diploma: tekst in de mijlpaal nu "CWO C"
create or replace function public.cwo5_stap(p_logboek uuid, p_stap text)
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

-- ---------------------------------------------------------------------
-- 13. Rechten op functies en audit
-- ---------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated;
revoke execute on function public.nieuw_account(), public.zet_bewerkt(), public.audit(), public.check_go_aanvraag(),
                           public.traject_bij_functie(), public.zet_activiteit() from authenticated;

create trigger audit after insert or update or delete on public.registraties
  for each row execute function public.audit();
