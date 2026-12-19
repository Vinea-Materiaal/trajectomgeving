# Trajectomgeving · Vinea Zeilscholen

Online omgeving voor de trajecten van kaderleden, hoofdinstructeurs en trainers in opleiding van Vinea Zeilscholen (Commissie Watersport, portefeuille Opleidingen).

Zien waar je staat, wie je laatst begeleidde en waar je aan werkt. De werking staat in `docs/datamodel.md` (v2, na de feedbackronde van de opleiders); demo v0.9 is nog de referentie voor het uiterlijk.

## Opbouw

| Map | Wat |
|---|---|
| `app/` | De website: React + Vite + TypeScript. Praat rechtstreeks met Supabase. |
| `supabase/` | Database: migraties (schema, rechten), seed-data en tests. |
| `docs/` | Afspraken en ontwerpkeuzes. |
| `.github/workflows/` | Controle bij elke wijziging en publicatie naar GitHub Pages. |

## Omgevingen

| | Supabase-project | Site |
|---|---|---|
| **Test** | `fvdivewsldvgftgrtwhi` | https://traject-test.vineastaf.nl/ |
| **Live** | `pemuuiqievloitnifmfl` | volgt later (voorstel: https://traject.vineastaf.nl/) |

We bouwen en testen eerst alleen op **test**. Live raken we pas aan als de test is afgerond.

## Lokaal draaien

```bash
cd app
cp .env.example .env.local   # vul de anon-sleutel van het testproject in
npm install
npm run dev
```

## Spelregels

- **Geen geheimen in de repository.** De Project URL en de anon-sleutel zijn publiek. De `service_role`-sleutel en databasewachtwoorden staan alleen in de wachtwoordmanager van de beheerders, nooit in code, issues of chat.
- **Geen echte persoonsgegevens** in code, seed-data of tests. Gebruik verzonnen namen.
- **Rechten zitten in de database** (Row Level Security). De frontend verbergt alleen; de database bepaalt wat iemand mag zien en doen.
- **Alleen op uitnodiging.** Zelf registreren staat uit.
- Wijzigingen aan het schema gaan altijd via een migratie in `supabase/migrations/`.

## Beheer

Eigenaar: Vinea Zeilscholen (projectaccount `vinea.materiaal@gmail.com`). Beheerders: Tobias Verspeek en een medebeheerder.
