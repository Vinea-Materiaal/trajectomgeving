-- Tabelrechten voor ingelogde gebruikers expliciet vastleggen.
-- Online Supabase-projecten geven nieuwe tabellen niet altijd automatisch rechten
-- aan 'authenticated'. Welke RIJEN iemand ziet of wijzigt, blijft geregeld door RLS.
-- Niet-ingelogd (anon) krijgt niets.

grant usage on schema public to authenticated;

grant select, insert, delete on all tables in schema public to authenticated;
grant update on all tables in schema public to authenticated;

-- Bij eigen correcties mag alleen de tekst (logboek, opmerkingen) of de naam (profiel) wijzigen
revoke update on public.logboek, public.opmerkingen, public.profielen from authenticated;
grant update (tekst) on public.logboek, public.opmerkingen to authenticated;
grant update (naam) on public.profielen to authenticated;

-- De audit-log schrijft alleen de database zelf
revoke insert, update, delete on public.audit_log from authenticated;

grant usage, select on all sequences in schema public to authenticated;

revoke all on all tables in schema public from anon;
