-- Welke modules mag de coach van deze inzet begeleiden?
-- Nodig voor het kiezen van de focus: een kaderlid mag de bevoegdheden van zijn coach
-- niet zelf inlezen, maar moet wel weten welke clusters hij kan kiezen.
-- Geeft alleen iets terug aan wie de inzet mag inzien.

create function public.bevoegde_modules(p_inzet uuid)
returns setof uuid language sql stable security definer set search_path = '' as $$
  select m.id from public.modules m
  where m.afsluiting <> 'stappen'          -- B4 werkt met stappen, niet met weekfocus
    and public.mag_inzet_inzien(p_inzet)
    and (public.is_opleider() or public.coach_bevoegd(p_inzet, m.id));
$$;

revoke execute on function public.bevoegde_modules(uuid) from public, anon;
grant execute on function public.bevoegde_modules(uuid) to authenticated;

-- B4 (module met stappen) kan ook geen weekfocus krijgen, ook niet via een opleider.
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
