-- =====================================================================
-- Accounts (stap 6), besluiten Tobias 18 december 2026
--
-- * Alleen op uitnodiging. Uitnodigen doet de Edge Function "uitnodigen" (die controleert met
--   mag_accounts_beheren of de aanroeper opleider, OiO of beheerder is). Functies zet de app daarna
--   met de bestaande regels voor de tabel rollen.
-- * Inloggen met een e-mailcode van 6 cijfers. Code kwijt of uitgelogd: op de site opnieuw aanvragen.
-- * "Inactief" is een label, geen blokkade: wie inactief is, kan gewoon inloggen en het eigen traject
--   zien, maar staat standaard niet in de lijsten. Alleen een opleider (of beheerder) zet het; het gaat
--   nooit vanzelf. Accounts worden nooit automatisch verwijderd.
-- =====================================================================

alter table public.profielen
  add column if not exists uitgenodigd_door uuid references public.profielen (id) on delete set null,
  add column if not exists uitgenodigd_op   timestamptz,
  add column if not exists actief_gewijzigd_door uuid references public.profielen (id) on delete set null,
  add column if not exists actief_gewijzigd_op   timestamptz;
comment on column public.profielen.actief is 'Label: niet meer actief bij Vinea (geen blokkade). Alleen een opleider of beheerder zet het; nooit automatisch.';

-- Wie mag accounts beheren (uitnodigen, naam en e-mail wijzigen, actief zetten)?
create or replace function public.mag_accounts_beheren()
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_opleider() or public.is_beheerder();
$$;

-- Bij een nieuw account: naam en wie uitnodigde uit de uitnodiging
create or replace function public.nieuw_account()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_door uuid;
begin
  begin
    v_door := nullif(new.raw_user_meta_data ->> 'uitgenodigd_door', '')::uuid;
  exception when others then v_door := null;
  end;
  insert into public.profielen (id, naam, uitgenodigd_door, uitgenodigd_op)
  values (new.id, coalesce(nullif(trim(new.raw_user_meta_data ->> 'naam'), ''), split_part(new.email, '@', 1)),
          case when exists (select 1 from public.profielen where id = v_door) then v_door end,
          case when v_door is not null then now() end);
  return new;
end $$;

-- Lijst van alle mensen, voor Beheer → Mensen (alleen opleiders, OiO's en beheerders)
create or replace function public.mensen()
returns table (id uuid, naam text, email text, functies text[], actief boolean, laatst_ingelogd timestamptz,
               uitgenodigd_op timestamptz, uitgenodigd_door text, aangemaakt_op timestamptz, bevestigd boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.mag_accounts_beheren() then raise exception 'Mensen beheren doen alleen opleiders, OiO''s en beheerders'; end if;
  return query
  select p.id, p.naam, u.email::text,
         coalesce((select array_agg(r.rol::text order by r.rol::text) from public.rollen r where r.profiel_id = p.id), '{}'),
         p.actief, u.last_sign_in_at, coalesce(p.uitgenodigd_op, u.invited_at), d.naam, u.created_at,
         u.email_confirmed_at is not null or u.last_sign_in_at is not null
  from public.profielen p
  join auth.users u on u.id = p.id
  left join public.profielen d on d.id = p.uitgenodigd_door
  order by p.naam;
end $$;

-- Bestaat er al een account met dit e-mailadres? (voor het uitnodigen: dan alleen functies toevoegen)
create or replace function public.account_bij_email(p_email text)
returns uuid language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.mag_accounts_beheren() then raise exception 'Alleen opleiders, OiO''s en beheerders'; end if;
  return (select id from auth.users where lower(email) = lower(trim(p_email)) limit 1);
end $$;

-- Naam wijzigen (iemand zelf kan dat al via de tabel; dit is voor opleiders en beheerders)
create or replace function public.zet_naam(p_profiel uuid, p_naam text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.mag_accounts_beheren() and p_profiel <> auth.uid() then raise exception 'Alleen opleiders, OiO''s en beheerders'; end if;
  if nullif(trim(p_naam), '') is null then raise exception 'Vul een naam in'; end if;
  update public.profielen set naam = trim(p_naam) where id = p_profiel;
  if not found then raise exception 'Onbekend account'; end if;
end $$;

-- Actief of inactief zetten: alleen een opleider of beheerder, nooit automatisch
create or replace function public.zet_actief(p_profiel uuid, p_actief boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.mag_accounts_beheren() then raise exception 'Actief of inactief zet alleen een opleider of beheerder'; end if;
  update public.profielen set actief = p_actief, actief_gewijzigd_door = auth.uid(), actief_gewijzigd_op = now()
   where id = p_profiel and actief is distinct from p_actief;
end $$;

revoke execute on function public.mag_accounts_beheren(), public.mensen(), public.account_bij_email(text),
  public.zet_naam(uuid, text), public.zet_actief(uuid, boolean) from public, anon;
grant execute on function public.mag_accounts_beheren(), public.mensen(), public.account_bij_email(text),
  public.zet_naam(uuid, text), public.zet_actief(uuid, boolean) to authenticated;
revoke execute on function public.nieuw_account() from public, anon, authenticated;
