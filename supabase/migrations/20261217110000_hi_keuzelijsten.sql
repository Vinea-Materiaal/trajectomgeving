-- HI-traject: nieuwe keuzewaarden. Eigen migratie: een nieuwe enum-waarde mag niet in dezelfde
-- transactie worden gebruikt als waarin hij is toegevoegd.
-- * afsluiting 'geen': het traject van een hoofdinstructeur toetst niets.
-- * registratie_soort 'let_op' (Waar let ik op? vóór de week) en 'reflectie'.
alter type public.afsluiting add value if not exists 'geen';
alter type public.registratie_soort add value if not exists 'let_op';
alter type public.registratie_soort add value if not exists 'reflectie';
