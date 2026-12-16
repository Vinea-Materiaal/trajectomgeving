-- =====================================================================
-- Traject van een hoofdinstructeur (besluiten Tobias 16 december 2026)
--
-- * Ontwikkelinstrument: niets getoetst, geen mijlpalen, geen stand per cluster.
-- * Iedereen met de functie HI krijgt het traject, ook ervaren HI's.
-- * Zelfscan per module (nieuw voor mij / in ontwikkeling / gaat goed / kan anderen helpen),
--   één of twee focusmodules en een eerste stap. Geen vaste momenten: elke scan wordt op datum
--   bewaard, zodat de groei per module zichtbaar is.
-- * Vastleggen: "Waar let ik op?" (let_op) en "Reflectie", alleen door de HI zelf.
--   Collega-HI's en opleiders reageren (opmerking, eventueel als reactie op een item).
-- * Alles in het HI-traject is zichtbaar voor alle HI's en opleiders. Kaderleden, trainers
--   en TiO's zien niets. Feedback van het kader op de HI komt niet in de site.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Wie ziet een HI-traject? De HI zelf, elke andere HI en opleiders.
-- ---------------------------------------------------------------------
create or replace function public.mag_inzien(p uuid, t text)
returns boolean language sql stable security definer set search_path = '' as $$
  select p = auth.uid()
      or public.is_opleider()
      or (t in ('kader', 'hi') and public.heeft_rol('hi'))
      or (t = 'trainer' and public.heeft_rol('trainer'));
$$;

-- Wie de functie HI krijgt, krijgt meteen het HI-traject (ook bestaande HI's)
create or replace function public.traject_bij_functie()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.rol = 'kaderlid' then
    insert into public.deelnames (profiel_id, traject_id) values (new.profiel_id, 'kader') on conflict do nothing;
  elsif new.rol = 'tio' then
    insert into public.deelnames (profiel_id, traject_id) values (new.profiel_id, 'trainer') on conflict do nothing;
  elsif new.rol = 'hi' then
    insert into public.deelnames (profiel_id, traject_id) values (new.profiel_id, 'hi') on conflict do nothing;
  end if;
  return new;
end $$;

insert into public.deelnames (profiel_id, traject_id)
select profiel_id, 'hi' from public.rollen where rol = 'hi'
on conflict do nothing;

-- Het HI-traject heeft geen stand per cluster en geen afronding
create function public.check_clusterstand()
returns trigger language plpgsql set search_path = '' as $$
begin
  if exists (select 1 from public.clusters c join public.modules m on m.id = c.module_id
             where c.id = new.cluster_id and m.afsluiting = 'geen') then
    raise exception 'In dit traject houd je geen stand per cluster bij';
  end if;
  return new;
end $$;
create trigger clusterstand_controle before insert or update on public.clusterstand
  for each row execute function public.check_clusterstand();

-- module_status en de tellers slaan het HI-traject over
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

-- ---------------------------------------------------------------------
-- 2. Zelfscan: elke scan op datum, de nieuwste is de huidige stand
-- ---------------------------------------------------------------------
create type public.hi_niveau as enum ('nieuw', 'ontwikkeling', 'goed', 'helpen');

create table public.hi_scans (
  id          uuid primary key default gen_random_uuid(),
  deelname_id uuid not null references public.deelnames (id) on delete cascade,
  datum       date not null default current_date,
  eerste_stap text check (length(eerste_stap) <= 2000),
  door        uuid not null default auth.uid() references public.profielen (id),
  op          timestamptz not null default now()
);
comment on table public.hi_scans is 'Zelfscan van een HI op een datum. De nieuwste is de huidige stand; de oudere laten de groei zien.';
create index on public.hi_scans (deelname_id, datum);

create table public.hi_scan_modules (
  scan_id   uuid not null references public.hi_scans (id) on delete cascade,
  module_id uuid not null references public.modules (id) on delete cascade,
  niveau    public.hi_niveau not null,
  focus     boolean not null default false,
  primary key (scan_id, module_id)
);

alter table public.hi_scans        enable row level security;
alter table public.hi_scan_modules enable row level security;

create policy hi_scans_lezen on public.hi_scans for select to authenticated
  using (public.mag_deelname_inzien(deelname_id));
create policy hi_scan_modules_lezen on public.hi_scan_modules for select to authenticated
  using (exists (select 1 from public.hi_scans s where s.id = scan_id and public.mag_deelname_inzien(s.deelname_id)));

grant select on public.hi_scans, public.hi_scan_modules to authenticated;
revoke all on public.hi_scans, public.hi_scan_modules from anon;

-- De HI bewaart een zelfscan: p_modules = [{"module": uuid, "niveau": "goed", "focus": true}, ...]
create function public.bewaar_zelfscan(p_deelname uuid, p_modules jsonb, p_eerste_stap text default null, p_datum date default current_date)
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

  insert into public.hi_scans (deelname_id, datum, eerste_stap) values (p_deelname, p_datum, nullif(trim(p_eerste_stap), ''))
  returning id into v_id;
  for v_m in select * from jsonb_array_elements(p_modules) loop
    if not exists (select 1 from public.modules where id = (v_m ->> 'module')::uuid and traject_id = 'hi') then
      raise exception 'Deze module hoort niet bij het HI-traject';
    end if;
    insert into public.hi_scan_modules (scan_id, module_id, niveau, focus)
    values (v_id, (v_m ->> 'module')::uuid, (v_m ->> 'niveau')::public.hi_niveau, coalesce((v_m ->> 'focus')::boolean, false));
  end loop;
  return v_id;
end $$;

create function public.verwijder_zelfscan(p_scan uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from public.hi_scans s using public.deelnames d
   where s.id = p_scan and d.id = s.deelname_id and d.profiel_id = auth.uid();
  if not found then raise exception 'Alleen de HI zelf haalt een zelfscan weg'; end if;
end $$;

-- ---------------------------------------------------------------------
-- 3. Vastleggen in het HI-traject
-- ---------------------------------------------------------------------
alter table public.registraties add column reactie_op uuid references public.registraties (id) on delete cascade;
comment on column public.registraties.reactie_op is 'Reactie op een ander item in hetzelfde traject (sparren tussen HI''s).';

create function public.check_registratie()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_d public.deelnames;
begin
  select * into v_d from public.deelnames where id = new.deelname_id;
  if new.soort in ('let_op', 'reflectie') then
    if v_d.traject_id <> 'hi' then raise exception '"Waar let ik op?" en "Reflectie" horen bij het HI-traject'; end if;
    if new.auteur_id <> v_d.profiel_id then raise exception 'Alleen de HI zelf schrijft "Waar let ik op?" en "Reflectie"'; end if;
  end if;
  if new.reactie_op is not null then
    if new.soort <> 'opmerking' then raise exception 'Een reactie is een opmerking'; end if;
    if not exists (select 1 from public.registraties where id = new.reactie_op and deelname_id = new.deelname_id) then
      raise exception 'Je reageert alleen op een item in hetzelfde traject';
    end if;
  end if;
  return new;
end $$;
create trigger registratie_controle before insert or update on public.registraties
  for each row execute function public.check_registratie();

grant update (reactie_op) on public.registraties to authenticated;

-- ---------------------------------------------------------------------
-- 4. Rechten op functies en audit
-- ---------------------------------------------------------------------
revoke execute on function public.bewaar_zelfscan(uuid, jsonb, text, date), public.verwijder_zelfscan(uuid) from public, anon;
grant execute on function public.bewaar_zelfscan(uuid, jsonb, text, date), public.verwijder_zelfscan(uuid), public.module_status(uuid) to authenticated;
revoke execute on function public.check_clusterstand(), public.check_registratie() from public, anon, authenticated;

create trigger audit after insert or update or delete on public.hi_scans
  for each row execute function public.audit();
