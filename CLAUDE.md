# CLAUDE.md

Istruzioni per Claude Code su questo repository. Rispondi e scrivi la documentazione in **italiano**.

## Cos'è

CSPOT4: web app (HTML + JS + jQuery, nessuna build) che fa da telecomando di Spotify Connect tramite la Spotify Web API, con una Lambda AWS (`lambda/`) che salva i dati utente su S3.

- Specifica e architettura **attuali** (risorse AWS, sicurezza, difetti noti): `docs/SPECIFICA-ARCHITETTURA.md`. Leggilo prima di modifiche non banali e tienilo aggiornato: descrive solo lo stato corrente.
- Storia degli interventi: `docs/STORIA.md` (aggiungi lì una voce quando chiudi un intervento). Incidente AWS di partenza: `HANDOFF-cspot4-sicurezza.md` (documento storico).

## Struttura

- `index.html`: unica pagina; l'**ordine dei `<script>` conta** (moduli = variabili globali).
- `auth/`: popup OAuth Spotify.
- `site/js/`: moduli. Centrali: `spotlib.js` (API Spotify + token), `asset.js` (store + persistenza), `the-main.js` (controller e comandi), `cloud.js` (client Lambda), `db2.js` (IndexedDB).
- `site/*.html`: frammenti caricati con `$.get`.
- `lambda/index.mjs`: Lambda `store-s3` v2 (Node 24, nessuna dipendenza), `GET`/`PUT /me/data` con token Spotify; deploy a mano con `paolo-admin` (vedi specifica § 7).

## Sviluppo locale

Non c'è un `package.json`. Serve un server statico dalla radice, perché i frammenti HTML sono caricati via XHR: `npx http-server -a 127.0.0.1 -p 8080 -c-1`, aperto su `http://127.0.0.1:8080/` (non `localhost`: è il redirect URI registrato su Spotify e l'origine ammessa dal CORS della Lambda). Da locale l'app usa i dati cloud reali.

Non ci sono test né linter: verifica le modifiche nel browser (console + rete).

## Regole di sicurezza (vincolanti)

- **Mai** scrivere segreti (client secret Spotify, token, chiavi AWS, PAT GitHub) nel codice, nei documenti, nei commit o nei messaggi. Il login usa PKCE: il client secret Spotify non serve e non deve tornare nel codice (il vecchio valore è nella storia git: non citarlo).
- **Nessuna modifica a risorse AWS** (IAM, S3, Lambda, CloudFront, Cognito) né deploy (`aws-sync.bat`, `aws-refresh-cache.bat`, `aws lambda update-*`) senza ok esplicito dell'utente per quella specifica operazione. L'account è sotto osservazione dopo un incidente.
- Comandi AWS in sola lettura: profilo CLI `paolo-operator` (progetto, usato anche dai `.bat`) o `paolo-admin` (gestione account); il vecchio profilo `paolo` non esiste più, sempre esplicito con `--profile`.
- JSON passati alla AWS CLI con `file://`: solo caratteri ASCII.
- Dati esterni (nomi di brani, playlist, artisti) nel DOM solo con `.text()`/`textContent`, mai con `.html()` o concatenazione in stringhe HTML.
- Nessun nuovo script da CDN senza `integrity` (SRI). Le pagine hanno una Content-Security-Policy nel `<meta>` di `index.html` e `auth/index.html`: una nuova risorsa esterna (script, CSS, immagini, API) va aggiunta lì, e niente script inline (`onclick=`, `<script>` con codice).

## Git

- Branch di lavoro: `multiuser`; principale: `master`.
- Commit e push solo su richiesta.
