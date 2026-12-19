# Accounts instellen in Supabase (testproject)

Eenmalig, door Tobias. Alleen het **testproject** (`fvdivewsldvgftgrtwhi`); het liveproject later op dezelfde manier.
Geheimen (SMTP-sleutel, service role) staan nooit in de repo of de chat.

## 1. Na het mergen van de pull request
1. GitHub → Actions → **Database bijwerken (testproject)** → Run workflow.
2. GitHub → Actions → **Edge Functions bijwerken (testproject)** → Run workflow.

## 2. Supabase → Authentication
1. **Sign In / Providers**
   - *Allow new users to sign up*: **uit** (alleen op uitnodiging).
   - Provider **Email**: aan; *Confirm email*: aan; *Email OTP Length*: **6**; *Email OTP Expiration*: **3600** seconden.
2. **URL Configuration**
   - *Site URL*: `https://traject-test.vineastaf.nl/`
   - *Redirect URLs*: `https://traject-test.vineastaf.nl/**` (en tijdelijk het oude adres `https://vinea-materiaal.github.io/trajectomgeving/**`).
3. **Emails → Templates** (sjablonen staan in `supabase/templates/`)
   - **Invite user**: onderwerp en tekst uit `uitnodiging.html`.
   - **Magic link**: onderwerp en tekst uit `inlogcode.html`.
   - **Confirm signup**: dezelfde tekst als Magic link (`inlogcode.html`). Wie is uitgenodigd maar nog nooit inlogde, krijgt dit sjabloon als hij een code vraagt.
4. **Emails → SMTP Settings**: Brevo, afzender `noreply@vineastaf.nl` ("Vinea Trajectomgeving"). Het domein vineastaf.nl is in Brevo geverifieerd (19 december 2026).
5. **Rate Limits**: e-mails per uur op minstens 100 (uitnodigen van een lijst).

## 3. Testen
1. Log in als opleider (Laurens, met wachtwoord) → ⚙ Beheer → Mensen → *Iemand uitnodigen*: `tobias.verspeek+uitnodiging@gmail.com`, functie kaderlid.
2. De uitnodiging komt in je eigen Gmail (afzender `noreply@vineastaf.nl`; kijk voor de zekerheid ook in de spam). De knop is alleen een link naar de site; het account is al klaar.
3. Log uit, vul op de site `tobias.verspeek+uitnodiging@gmail.com` in → *Stuur mij een code* → code invullen.
4. *Een lijst uitnodigen*: plak twee regels met `+lijst1` en `+lijst2`.

Een uitgenodigd account wordt meteen bevestigd (19 december 2026). Uitnodigingen van daarvoor zet je recht met *inlogcode sturen* in Beheer → Mensen: dat bevestigt eerst en stuurt dan de code.

Werkt de uitnodiging niet, dan staat de melding in Supabase → Edge Functions → uitnodigen → Logs.
