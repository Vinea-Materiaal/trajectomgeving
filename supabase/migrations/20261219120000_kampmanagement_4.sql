-- Kader module D heet voortaan "Kampmanagement 4" (besluit Tobias, 19 december 2026),
-- zoals in figuur 2 van het Traject van een kaderlid. Voorheen "PvB KS4" en daarvoor "Kampstaf 4".
-- De statusteksten volgen vanzelf: "Go Kampmanagement 4 open", "Kampmanagement 4 geslaagd".
update public.modules set pvb = 'Kampmanagement 4' where traject_id = 'kader' and code = 'D';
