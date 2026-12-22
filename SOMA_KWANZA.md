# TIMS – Terraviva Integrated Management System

## Kuuweka mtandaoni (bure)
1. Fungua zip hii.
2. Nenda https://app.netlify.com/drop na uburute folda **app** kwenye ukurasa huo. Utapata anwani ya mfumo (fungua akaunti ya Netlify ili ubaki nayo).
3. Kwenye Supabase: Authentication > URL Configuration. Weka anwani hiyo kwenye **Site URL** na **Redirect URLs**.

## Msimamizi wa kwanza (CEO)
1. Fungua mfumo, bofya **Create an account**. Tumia **barua pepe ile ile ya akaunti yako ya Supabase**.
2. Thibitisha kupitia barua pepe, kisha ingia.
3. Weka setup code uliyopewa. Inatumika mara moja tu.

## Kabla ya kuwaalika wengine: barua pepe
Huduma ya barua pepe ya Supabase ya majaribio hutuma **kwa timu ya mradi wako tu**. Weka SMTP yako (mf. Resend au Brevo):
https://supabase.com/docs/guides/auth/auth-smtp
Usizime "Confirm email" ili kukwepa hili.

## Mtiririko wa kazi
- Mtu anajisajili mwenyewe > wewe unaenda **Users & roles**, unampa jukumu na kumuunganisha na rekodi yake ya Member au Employee.
- Mkuu wa idara: **Departments > Edit > Department head**.
- Msimamizi wa mfanyakazi: **Employees > Edit > Supervisor**.
- Michango: **Contributions due > Charge all active members** > **Record payment** > mtu wa pili **Verify** (Payments) > **Receipt**.
  (Super Administrator pekee anaweza kuthibitisha alichorekodi mwenyewe.)
- Kuhamisha data ya Excel: hifadhi kama CSV, kisha **Members > Import CSV** (vichwa vya safu kama vya Export CSV; tarehe YYYY-MM-DD).

## Mipangilio
- Sarafu: `app/config.js` (sasa ni KES).
- Kategoria za michango, matumizi n.k.: **Categories & lists**.

## Bado havijajengwa
- Vikumbusho vya moja kwa moja kwa email/SMS (yaliyochelewa yanaonekana ndani ya mfumo kama "Overdue").
- Kalenda ya kuona kwa mwezi, na uthibitisho wa hatua mbili (2FA).
- Backup ya moja kwa moja: hakikisha mpango wako wa Supabase unaitoa, au fanya Export mara kwa mara.
- Sehemu ya 13 na zinazofuata za hati zilikatika.

## Kumbuka
Mradi wa bure wa Supabase unaweza kusimamishwa ukikaa muda bila kutumika; unaurudisha kwenye dashibodi.
`db/schema_full.sql` ni nakala ya muundo wa kanzidata (tayari umewekwa; usiuendeshe tena).
