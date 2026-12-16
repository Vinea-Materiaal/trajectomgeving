# Instructies voor Claude in deze repository

- Schrijf in het Nederlands: commits, documentatie en teksten in de app.
- Lees eerst `README.md`, `docs/afspraken.md` en `docs/datamodel.md`. De werking volgt datamodel v2 (feedbackronde opleiders, 17 december 2026); demo v0.9 (in Tobias' VINEA-map, `1. Commissie & beleid/Trajectplatform`) is nog de referentie voor het uiterlijk.
- Nooit geheimen (service_role-sleutel, databasewachtwoord) of echte persoonsgegevens in code, seed-data of tests.
- Werk eerst alleen met het testproject (`fvdivewsldvgftgrtwhi`). Het liveproject (`pemuuiqievloitnifmfl`) alleen na expliciet akkoord van Tobias.
- Schemawijzigingen altijd als migratie in `supabase/migrations/`, met RLS-tests in `supabase/tests/`.
- Bij een grotere wijziging eerst een voorstel, pas bouwen na akkoord.
