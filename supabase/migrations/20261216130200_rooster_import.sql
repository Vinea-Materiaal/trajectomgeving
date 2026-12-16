-- Rooster inladen (keuze A, akkoord Tobias 16 december 2026).
-- De opleiders laden het bestaande rooster als CSV in; de app zet elke regel om naar
-- {"email", "activiteit", "locatie", "functie"} en roept deze functie aan.
-- Daarna kiezen de opleiders per vakje alleen nog de coach.
--
-- * Alleen opleider/OiO.
-- * Personen worden gevonden op e-mailadres. Onbekende adressen worden teruggemeld,
--   er worden geen accounts aangemaakt (dat doet de beheerder met een uitnodiging).
-- * Een bestaande regel (zelfde persoon, zelfde activiteit) wordt bijgewerkt;
--   een gekozen coach blijft staan.
-- * Kaderleden zonder kadertraject krijgen er automatisch een.

create function public.importeer_rooster(p_seizoen int, p_rijen jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  r jsonb;
  v_persoon uuid; v_activiteit uuid; v_locatie uuid; v_functie public.functie;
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
    begin
      v_functie := lower(trim(coalesce(r ->> 'functie', 'kader')))::public.functie;
    exception when invalid_text_representation then v_functie := null;
    end;

    if v_persoon is null or v_activiteit is null or v_locatie is null or v_functie is null then
      v_fouten := v_fouten || jsonb_build_object(
        'regel', v_regel,
        'reden', concat_ws(', ',
          case when v_persoon    is null then 'onbekend e-mailadres' end,
          case when v_activiteit is null then 'onbekende activiteit' end,
          case when v_locatie    is null then 'onbekende locatie' end,
          case when v_functie    is null then 'onbekende functie' end));
      continue;
    end if;

    insert into public.inzet (activiteit_id, locatie_id, persoon_id, functie)
    values (v_activiteit, v_locatie, v_persoon, v_functie)
    on conflict (activiteit_id, persoon_id) do update
      set locatie_id = excluded.locatie_id, functie = excluded.functie;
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

revoke execute on function public.importeer_rooster(int, jsonb) from public, anon;
grant execute on function public.importeer_rooster(int, jsonb) to authenticated;
