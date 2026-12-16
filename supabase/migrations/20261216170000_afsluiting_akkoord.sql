-- Fase 2: nieuwe soort afsluiting voor het traject van een trainer.
-- akkoord = alleen een opleider of OiO sluit de module af (A: CWO V-diploma, B: PvB 4.1, C: inzet, D: PvB 4.8).
-- Staat in een eigen migratie: een nieuwe enum-waarde mag niet in dezelfde transactie worden gebruikt.
alter type public.afsluiting add value if not exists 'akkoord';
