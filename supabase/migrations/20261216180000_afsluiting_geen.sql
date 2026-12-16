-- Fase 3: het traject van een hoofdinstructeur toetst niets. Soort afsluiting 'geen'.
-- Eigen migratie: een nieuwe enum-waarde mag niet in dezelfde transactie worden gebruikt.
alter type public.afsluiting add value if not exists 'geen';
