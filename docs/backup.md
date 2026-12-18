# Back-ups

Workflow **"Back-up database"** (`.github/workflows/backup.yml`): maandag en donderdag 's nachts, en met de hand (Actions → Back-up database → Run workflow).

- Per project (test, en live zodra `SUPABASE_DB_PASSWORD_LIVE` bestaat) een bestand `backup-<project>-<datum>.tar.gz.gpg` met de structuur (`schema.sql`), de gegevens (`data.sql`), de accounts (`auth.sql`) en de lijst met migraties.
- **Versleuteld** met `BACKUP_WACHTWOORD` (AES-256). De repository is openbaar, dus nooit onversleuteld. Bewaar het wachtwoord in de wachtwoordmanager én bij de tweede beheerder: zonder wachtwoord is de back-up waardeloos.
- Te downloaden onderaan de run (Artifacts), 90 dagen bewaard.
- De regelmatige verbinding helpt ook tegen het pauzeren van een gratis project na een week zonder gebruik (geen garantie).
- Let op: GitHub zet geplande workflows uit als er 60 dagen niets in de repository gebeurt. Dan krijg je een mail; zet hem weer aan onder Actions.

## Eenmalig instellen (Tobias)
1. Bedenk een lang wachtwoord en zet het in de wachtwoordmanager.
2. GitHub → repository → Settings → Secrets and variables → Actions → **New repository secret**: `BACKUP_WACHTWOORD`.
3. Actions → **Back-up database** → Run workflow. Controleer dat er onderaan een bestand staat.

## Terugzetten (alleen in nood, eerst overleggen)
1. Download het bestand en ontsleutel: `gpg -d backup-live-2027-07-01.tar.gz.gpg | tar xzf -`
2. In een **leeg** Supabase-project: eerst `schema.sql`, dan `auth.sql`, dan `data.sql` (bijv. met `psql` en de verbindingsgegevens uit Supabase → Connect).
3. Daarna de instellingen (workflow "Instellingen bijwerken") en de Edge Functions opnieuw zetten.
Test het terugzetten één keer vóór live, in een tijdelijk project.
