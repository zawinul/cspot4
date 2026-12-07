# CSPOT4: storia degli interventi

*Registro degli interventi fatti sul progetto, per riferimento futuro. Lo stato attuale è descritto in `SPECIFICA-ARCHITETTURA.md`; l'incidente di sicurezza AWS e lo stato delle risorse prima degli interventi sono in `../HANDOFF-cspot4-sicurezza.md`. Non contiene segreti.*

---

## 1. Punto di partenza (05/12/2026)

Il progetto, scritto tra il 2017 e il 2024 senza strumenti AI, è stato ripreso dopo un incidente di sicurezza sull'account AWS. L'incidente e la prima messa in sicurezza (cancellazione del ruolo Cognito Unauth il 30/11/2026, su richiesta del security team AWS) sono descritti nell'handoff.

Stato del repository: branch `multiuser` con 20 file modificati o cancellati non committati, versione `"29 sel playlists"`, nessuna documentazione.

### 1.1 Problemi di sicurezza trovati

| # | Problema | Gravità | Esito |
|---|---|---|---|
| S-1 | Token GitHub (PAT) nell'URL del remote `origin` del `.git/config` locale. La copia di `.git/` pubblicata nel bucket del sito (caricata il 13/03/2023) non lo conteneva. | Medio | Remote ripulito, credenziali gestite da Git Credential Manager (account `zawinul`), 06/12/2026. Revoca del PAT su GitHub lasciata all'utente. |
| S-2 | Client secret Spotify in chiaro nel client (`auth/auth.js`, `spotlib.js`), flusso Authorization Code con secret. | Critico | Passaggio a PKCE e rotazione del secret, 06/12/2026 (§ 2.3). |
| S-3 | Lambda `store-s3` senza autenticazione: bucket e chiave presi dall'URL, CORS `*`, risposte di debug con l'intero `event`. Chiunque conoscesse un id Spotify (pubblico) poteva leggere e sovrascrivere i dati di quell'utente. | Alto | Lambda v2, 06/12/2026 (§ 2.5). |
| S-4 | Bucket del sito pubblico con `GetObject` e `ListBucket` per tutti; `aws-sync.bat` pubblicava l'intera radice del repository, compresi `.git/`, `.vscode/`, `lambda/`, i `.bat` e gli handoff. | Alto | Pulizia del bucket, deploy ristretto, bucket privato con OAC, 06/12/2026 (§ 2.1, § 2.6). |
| S-5 | XSS: nomi di brani e playlist inseriti nel DOM come HTML (`rot-label.js`, `msg.js`). Una playlist pubblica con un nome costruito apposta poteva eseguire codice e rubare il refresh token. | Alto | `.text()` al posto di `.html()`, 06/12/2026 (§ 2.4). |
| S-6 | `postMessage(..., "*")` dal popup di login e nessun controllo dell'origine nel ricevente. | Medio | Corretto con PKCE (§ 2.3). |
| S-7 | `state` OAuth fisso (`jumpback`) e mai verificato. | Medio | Corretto con PKCE (§ 2.3). |
| S-8 | Access e refresh token in `localStorage`; il refresh token ruotato non veniva salvato. | Medio | Solo il refresh token resta in `localStorage`, ruotato correttamente; protezione affidata a XSS corretto + CSP. |
| S-9 | Librerie vecchie, kit Font Awesome caricato come script da dominio terzo, nessuna SRI. | Basso-medio | SRI e CSS statico di Font Awesome, 06/12/2026 (§ 2.6). jQuery e moment non aggiornati. |
| S-10 | `debugger;` e log verbosi in produzione, compresa la risposta del token in console. | Basso | Tolti da `auth.js` con PKCE; altri ancora presenti. |

### 1.2 Difetti funzionali trovati

Elencati come D-1 … D-13 nella prima versione della specifica. Risolti il 06/12/2026:

- **D-8**: con più dispositivi e nessuno attivo l'avvio si bloccava (`curdev.id` su `null`, chiamata a `ko()` inesistente);
- **D-10**: chiamate concorrenti a `getToken` facevano più refresh o aprivano più popup;
- **D-11**: un refresh token rifiutato restava in `localStorage`;
- **D-13**: la Lambda restituiva un oggetto di debug invece di 404;
- **D-1, in parte**: `index.html` includeva `visible-timeout.js`, cancellato; l'include è stato tolto.

Gli altri sono ancora aperti e sono descritti nella specifica (§ 10).

## 2. Interventi del 06/12/2026

### 2.1 Bucket del sito e deploy

- Verificato che la `.git/` pubblicata non contenesse token, poi **cancellata dal bucket** `spotify.andrenacci.com` (322 oggetti; il bucket non aveva versioning). Cancellati anche `.vscode/`, `.gitignore`, `lambda/`, i `.bat` e i file di sviluppo; invalidazione CloudFront.
- Tolto dalla bucket policy il `ListBucket` pubblico.
- `aws-sync.bat` riscritto: pubblica solo `index.html`, `auth/` e `site/` (con `--delete`, esclusi `*.less`, `idee.txt`, `awstest.html`). Il primo deploy ha tolto 10 file remoti non più presenti in locale, fra cui `site/js/aws.js` (Cognito).
- I `.bat` usano il profilo `paolo-operator` (il vecchio profilo `paolo` non esiste più).

### 2.2 Repository

- Commit dello stato di `multiuser`, prima documentazione (`docs/SPECIFICA-ARCHITETTURA.md`, `CLAUDE.md`).
- Remote ripulito dal token; push con Git Credential Manager dopo aver rimosso dal Credential Manager di Windows una credenziale vecchia (`git:https://5740114@github.com`).

### 2.3 Login Spotify con PKCE

Prima: Authorization Code con client secret nel client; popup con `state=jumpback`; token mandati con `postMessage(btoa(...), "*")`; il ricevente accettava qualunque messaggio; access token, refresh token e scadenza in `localStorage`.

Dopo:

- `auth/auth.js` genera `code_verifier` e `state` casuali (in `sessionStorage`), usa `code_challenge_method=S256`, verifica lo `state`, scambia il code senza secret e manda il risultato solo a `location.origin`.
- `spotlib.js` rinnova il token senza secret, salva il refresh token ruotato, cancella quello rifiutato, condivide una sola richiesta fra chiamate concorrenti e accetta messaggi solo dal proprio popup.
- Client id in `auth/spotify-config.js`.
- Provato in locale (`http://127.0.0.1:8080/auth/index.html` aggiunto ai redirect URI) e in produzione. Spotify ha accettato senza secret anche il refresh token emesso dal vecchio flusso: non è servito rifare il login.
- Dopo il deploy l'utente ha **ruotato il client secret** nella dashboard Spotify: il valore rimasto nella storia git non è più valido.

### 2.4 XSS e avvio senza dispositivo

- `msg.js` e `rot-label.js` (anche la copia usata per lo scorrimento) inseriscono i testi con `.text()`. Verificato nel browser con un nome contenente `<img onerror=...>`.
- `initialize-device.js` e `the-main.js`: niente errore senza dispositivo attivo; scelta annullata o non valida trattata come rinuncia; l'app parte anche senza dispositivo (D-8).

### 2.5 Lambda `store-s3` v2

Prima (Node 16, `aws-sdk` v2, file `lambda/index.js` e `lambda/store-s3.js`):

| Metodo | Path | Effetto |
|---|---|---|
| `GET` | `/<bucket>/<key>` | `getObject`; se l'oggetto mancava, risposta di debug con l'intero `event` |
| `POST`/`PUT` | `/<bucket>/<key>` | `putObject` del body, risposta di debug |

Ruolo con `s3:*` sul bucket dati più azioni a livello di account (fra cui `s3:PutAccountPublicAccessBlock`, `s3:CreateJob`); Function URL senza autenticazione e CORS `*`.

Dopo: contratto `GET`/`PUT /me/data` con token Spotify, descritto nella specifica (§ 7). Operazioni su AWS:

- versioning e regola di scadenza a 30 giorni sul bucket `spotify-user-data`;
- policy del ruolo ridotta a `GetObject`/`PutObject` sugli oggetti e `ListBucket` sul bucket;
- runtime `nodejs22.x`, variabile `BUCKET`, timeout 10 s, nuovo codice;
- CORS della Function URL limitato al dominio dell'app e a `http://127.0.0.1:8080`;
- concorrenza riservata 5;
- cancellato l'oggetto `87hfgkglfymd35y9spwid0rph` (2024, non più usato).

Nessuna migrazione dei dati: la chiave resta l'id Spotify.

### 2.6 Hosting, CSP e header

- **CSP** nel `<meta>` di `index.html` e `auth/index.html`; tolto `onload="init()"` dal popup.
- **SRI** (SHA-384) su moment, locale `it`, underscore; il kit `use.fontawesome.com` sostituito con il CSS statico di Font Awesome 4.7 da cdnjs.
- **OAC** `E39SQ53UF6VTYV` sulla distribuzione `E150W611M1TT5C`, con passaggio graduale: prima il permesso a CloudFront nella bucket policy, poi l'OAC, poi la rimozione dell'accesso pubblico, l'attivazione di Block Public Access e la cancellazione del website hosting.
- **Redirect http → https** su CloudFront.
- **Response headers policy** `cspot4-security-headers`: HSTS 1 anno, `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`.

### 2.7 Pulizia delle risorse AWS non usate

Backup in `C:\prove\backup-aws\`: il bucket `cspot4` completo in `cspot4\` (44 file più la cartella vuota `users/`, 5,3 MB) e in `config\` policy, ruoli, identity pool, esportazione delle API e codice di `spotifyLambda`.

Cancellati:

| Risorsa | Note |
|---|---|
| Bucket `cspot4` (us-east-1) | Versione 2018–2022 dell'app; la sua policy dava `s3:*` al ruolo Cognito Auth |
| Identity pool `cspot4pool` | Accettava ancora identità anonime |
| Ruolo `Cognito_cspot4poolAuth_Role` | Del 2018, mai usato |
| Policy `cspot4-regola-accesso-unauth` (5 versioni) | `s3:*` su tutto, non più collegata |
| Lambda `spotifyLambda` e il suo log group | Node 6.10, ferma dal 2017 |
| API Gateway `mySpotifyService` e `mss2` | Del 2017 |
| Ruolo `my-service-dev-IamRoleLambdaExecution-OBVKOOK03ZXF` | Del 2016, con `AmazonDynamoDBFullAccess` |

### 2.8 Copie di sicurezza delle configurazioni precedenti

Nella cartella temporanea della sessione di lavoro (non garantita nel tempo) sono state salvate le configurazioni sostituite: policy del bucket del sito prima di ListBucket e prima di OAC, configurazione CloudFront precedente, policy del ruolo `store-s3` precedente, codice della Lambda v1 (`store-s3-v1.zip`). Il codice v1 è comunque nella storia git (commit precedenti a `b481a1b`).

## 3. Interventi del 07/12/2026

### 3.1 Runtime della Lambda `store-s3` da Node 22 a Node 24

AWS ha avvisato che il supporto di `nodejs22.x` sta per finire (Node 22 esce dal supporto il 30/04/2027). Il runtime è stato portato a `nodejs24.x` con `update-function-configuration` (profilo `paolo-admin`), senza ricaricare il codice. Il codice era già compatibile: handler `async` senza callback (non più supportati in `nodejs24.x`), ESM senza dipendenze, `@aws-sdk/client-s3` incluso nel runtime. Verifica: una chiamata senza token risponde `401` con l'header CORS corretto e i log mostrano l'avvio del runtime `nodejs:24`. Ritorno indietro, se servisse: lo stesso comando con `--runtime nodejs22.x`.

## 4. Commit principali (branch `multiuser`)

| Commit | Contenuto |
|---|---|
| `da57d92` | Ripresa del progetto: documentazione, deploy ristretto |
| `209f9c8`, `bb2a97a` | Login PKCE; secret ruotato |
| `b8e87fe` | Profilo `paolo-operator` nella documentazione |
| `0aecbdd` | Correzione XSS (S-5) e avvio senza dispositivo (D-8) |
| `b481a1b` | Lambda v2 |
| `03e2ddc` | CSP e SRI |
| `cfe2e6e` | Documentazione di OAC, header e pulizia AWS |
