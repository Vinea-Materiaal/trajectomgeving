-- Fase 3: traject van een hoofdinstructeur (HI). Besluiten Tobias 16 december 2026.
-- * Ontwikkelinstrument: niets getoetst, geen mijlpalen.
-- * Zelfscan per module met vier niveaus (nieuw voor mij, in ontwikkeling, gaat goed, kan anderen helpen),
--   plus één of twee focusmodules en een eerste stap. Twee momenten: vóór en tijdens het seizoen.
-- * Mijn weken komen uit het rooster (inzet met functie hi): waar let ik op, reflectie, feedback van het
--   kader (vult de HI zelf in), en "delen met andere HI's" (standaard privé).
-- * Begeleider per week in de coachplanning (het coachveld van de HI-inzet), alleen opleider of OiO.
--   De begeleider leest alles mee, zet notities bij een week en reageert op de zelfscan.
-- * Collega-HI's zien zelfscan, leerpunten en gedeelde weken (waar let ik op en reflectie), niet de feedback.

create function public.is_hi()
returns boolean language sql stable security definer set search_path = '' as $$
  select public.heeft_rol('hi');
$$;

-- Begeleider van een HI is altijd een opleider of OiO
create function public.check_hi_begeleider()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.functie = 'hi' and new.coach_id is not null
     and not exists (select 1 from public.rollen where profiel_id = new.coach_id and rol in ('opleider', 'oio')) then
    raise exception 'De begeleider van een HI is een opleider of OiO';
  end if;
  return new;
end $$;
create trigger hi_begeleider before insert or update on public.inzet
  for each row execute function public.check_hi_begeleider();

-- Tabellen
create table public.hi_trajecten (
  profiel_id  uuid not null references public.profielen (id) on delete cascade,
  seizoen     int not null,
  leerpunten  text check (length(leerpunten) <= 4000),
  eerste_stap text check (length(eerste_stap) <= 2000),
  bewerkt_op  timestamptz not null default now(),
  primary key (profiel_id, seizoen)
);

create table public.hi_zelfscan (
  profiel_id uuid not null references public.profielen (id) on delete cascade,
  seizoen    int not null,
  moment     text not null check (moment in ('voor', 'tijdens')),
  module_id  uuid not null references public.modules (id) on delete cascade,
  niveau     text check (niveau in ('nieuw', 'ontwikkeling', 'goed', 'helpen')),
  focus      boolean not null default false,
  gewijzigd_op timestamptz not null default now(),
  primary key (profiel_id, seizoen, moment, module_id)
);

create table public.hi_weken (
  inzet_id   uuid primary key references public.inzet (id) on delete cascade,
  let_op     text check (length(let_op) <= 4000),
  reflectie  text check (length(reflectie) <= 4000),
  feedback   text check (length(feedback) <= 4000),
  gedeeld    boolean not null default false,
  bewerkt_op timestamptz not null default now()
);

create table public.hi_notities (
  id            uuid primary key default gen_random_uuid(),
  profiel_id    uuid not null references public.profielen (id) on delete cascade,
  seizoen       int not null,
  inzet_id      uuid references public.inzet (id) on delete cascade,
  soort         text not null check (soort in ('week', 'zelfscan')),
  tekst         text not null check (length(tekst) between 1 and 4000),
  auteur_id     uuid not null default auth.uid() references public.profielen (id),
  aangemaakt_op timestamptz not null default now(),
  bewerkt_op    timestamptz
);
create index on public.hi_notities (profiel_id);

alter table public.hi_trajecten enable row level security;
alter table public.hi_zelfscan  enable row level security;
alter table public.hi_weken     enable row level security;
alter table public.hi_notities  enable row level security;

-- Is deze inzet een HI-week van mij?
create function public.is_mijn_hi_week(i uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.inzet where id = i and persoon_id = auth.uid() and functie = 'hi');
$$;

-- Zelfscan en leerpunten: zichtbaar voor de HI, collega-HI's en opleiders; schrijven alleen de HI zelf
create policy hi_trajecten_lezen on public.hi_trajecten for select to authenticated
  using (profiel_id = auth.uid() or public.is_opleider() or public.is_hi());
create policy hi_trajecten_zelf on public.hi_trajecten for insert to authenticated
  with check (profiel_id = auth.uid() and public.is_hi());
create policy hi_trajecten_zelf_wijzigen on public.hi_trajecten for update to authenticated
  using (profiel_id = auth.uid()) with check (profiel_id = auth.uid());

create policy hi_zelfscan_lezen on public.hi_zelfscan for select to authenticated
  using (profiel_id = auth.uid() or public.is_opleider() or public.is_hi());
create policy hi_zelfscan_zelf on public.hi_zelfscan for insert to authenticated
  with check (profiel_id = auth.uid() and public.is_hi()
              and exists (select 1 from public.modules where id = module_id and traject_id = 'hi'));
create policy hi_zelfscan_zelf_wijzigen on public.hi_zelfscan for update to authenticated
  using (profiel_id = auth.uid()) with check (profiel_id = auth.uid());

-- Weken: de HI en opleiders lezen de tabel; collega's lezen gedeelde weken via collega_hi_weken() (zonder feedback)
create policy hi_weken_lezen on public.hi_weken for select to authenticated
  using (public.is_mijn_hi_week(inzet_id) or public.is_opleider());
create policy hi_weken_zelf on public.hi_weken for insert to authenticated
  with check (public.is_mijn_hi_week(inzet_id));
create policy hi_weken_zelf_wijzigen on public.hi_weken for update to authenticated
  using (public.is_mijn_hi_week(inzet_id)) with check (public.is_mijn_hi_week(inzet_id));

-- Notities van de begeleider: de HI en opleiders lezen; alleen opleiders/OiO schrijven
create policy hi_notities_lezen on public.hi_notities for select to authenticated
  using (profiel_id = auth.uid() or public.is_opleider());
create policy hi_notities_schrijven on public.hi_notities for insert to authenticated
  with check (public.is_opleider() and auteur_id = auth.uid()
              and (inzet_id is null or exists (select 1 from public.inzet where id = inzet_id and persoon_id = profiel_id and functie = 'hi')));
create policy hi_notities_eigen_corrigeren on public.hi_notities for update to authenticated
  using (auteur_id = auth.uid()) with check (auteur_id = auth.uid());
create policy hi_notities_verwijderen on public.hi_notities for delete to authenticated
  using (public.is_beheerder());

grant select, insert, update on public.hi_trajecten, public.hi_zelfscan, public.hi_weken to authenticated;
grant select, insert, delete on public.hi_notities to authenticated;
grant update (tekst) on public.hi_notities to authenticated;
revoke all on public.hi_trajecten, public.hi_zelfscan, public.hi_weken, public.hi_notities from anon;

create function public.zet_hi_notitie_bewerkt()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.tekst is distinct from old.tekst then new.bewerkt_op := now(); end if;
  return new;
end $$;
create trigger bewerkt before update on public.hi_notities for each row execute function public.zet_hi_notitie_bewerkt();

-- Gedeelde weken van collega-HI's (zonder feedback). Opleiders krijgen alle weken.
create function public.collega_hi_weken()
returns table (profiel_id uuid, inzet_id uuid, activiteit text, start date, locatie text, let_op text, reflectie text, gedeeld boolean)
language sql stable security definer set search_path = '' as $$
  select z.persoon_id, z.id, a.naam, a.start, l.naam, w.let_op, w.reflectie, w.gedeeld
  from public.hi_weken w
  join public.inzet z on z.id = w.inzet_id
  join public.activiteiten a on a.id = z.activiteit_id
  join public.locaties l on l.id = z.locatie_id
  where (public.is_hi() or public.is_opleider())
    and (w.gedeeld or public.is_opleider() or z.persoon_id = auth.uid())
  order by a.start desc;
$$;

-- HI's kennen elkaars naam; een HI kent de begeleider (staat al in ken_persoon via coach_id)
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
      or (public.is_hi() and exists (select 1 from public.rollen where profiel_id = p and rol = 'hi'))
      or exists (select 1 from public.cwo5_logboeken l join public.cwo5_aftekenaars a on a.logboek_id = l.id
                 where (l.profiel_id = auth.uid() and a.profiel_id = p)
                    or (l.profiel_id = p and a.profiel_id = auth.uid()));
$$;

-- Rooster: opnieuw inladen laat de begeleider van een HI-week staan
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
          coach_id = case when excluded.functie = public.inzet.functie and excluded.functie in ('kader', 'tio', 'hi')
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

revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated;
revoke execute on function public.nieuw_account(), public.zet_bewerkt(), public.audit(), public.check_go_aanvraag(),
  public.check_hi_begeleider(), public.zet_hi_notitie_bewerkt() from authenticated;

do $$
declare t text;
begin
  foreach t in array array['hi_trajecten', 'hi_zelfscan', 'hi_weken', 'hi_notities']
  loop
    execute format('create trigger audit after insert or update or delete on public.%I
                    for each row execute function public.audit()', t);
  end loop;
end $$;
