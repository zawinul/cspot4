# cspot4 (client web Spotify): stato e sicurezza su AWS

*Scritto il 05/12/2026 durante la messa in sicurezza dell'account AWS 071979381930 (progetto `C:\prove\aws-manage`), da prendere in carico nel progetto `C:\prove\cspot4`.*

Le risorse sono state verificate in sola lettura il 05/12/2026. Questo documento non contiene segreti (né il client secret Spotify né chiavi).

---

## 1. Contesto: perché questo documento

- **Novembre 2026:** l'account AWS è stato compromesso. Il 01–02/11 un attaccante ha usato chiavi IAM rubate e ha attivato modelli Bedrock. Le chiavi e gli utenti coinvolti sono stati poi ripuliti.
- **Coinvolgimento di cspot4:** durante l'indagine è emerso che l'app esponeva l'account intero.
  - **Ruolo `Cognito_cspot4poolUnauth_Role`:** chiunque poteva assumerlo **senza login**, tramite l'identity pool `cspot4pool`. L'ID del pool è nel JS pubblico del sito.
  - **La sua policy** `cspot4-regola-accesso-unauth` v5 concedeva `s3:*` su **tutti** i bucket dell'account.
  - **Uso registrato:** il ruolo è stato assunto più volte dal 01/11 al 28/11. L'ultimo uso è in eu-south-1, mentre l'app usa us-east-1, quindi è sospetto.
  - **Cosa è stato letto non si sa:** le letture S3 sono data event e non sono registrate in CloudTrail. Il contenuto dei bucket di cspot4 va **considerato esposto**.
- **Su richiesta del security team AWS**, il ruolo Unauth è stato **cancellato il 30/11/2026**. Prima è stato fatto un backup.
- **Pulizia del 05/12/2026:** è stato cancellato tutto ciò che nell'account non era usato. Le risorse di cspot4 sono state **lasciate intatte** su richiesta dell'utente.

## 2. Architettura attuale (come è oggi in produzione)

| Componente | Dettaglio |
|---|---|
| **Sito** | Bucket S3 `spotify.andrenacci.com` (us-east-1), **pubblico** (GetObject + ListBucket per `*`). Davanti c'è CloudFront `E150W611M1TT5C` (alias `spotify.andrenacci.com`, certificato wildcard ACM `*.andrenacci.com`), che legge dall'endpoint S3 come origine pubblica, senza OAC. Il deploy si fa con `aws-sync.bat` (profilo CLI `paolo-operator`, prima `paolo`) e `aws-refresh-cache.bat`. |
| **Login Spotify** | Lo scambio code→token e il refresh avvengono **nel browser** (`auth/auth.js`, `site/js/spotlib.js`) e usano il **client secret Spotify in chiaro**. I token stanno in `localStorage` (`cspot4Token`, `cspot4RefreshToken`). |
| **Dati utente** | `site/js/cloud.js` chiama la Lambda **`store-s3`** (eu-south-1) tramite la Function URL `https://ztodw5a5y6h7ykuermuznv3jtu0cadum.lambda-url.eu-south-1.on.aws/<bucket>/<id>`. GET legge, POST scrive. |
| **Bucket dati** | `spotify-user-data` (eu-south-1), privato (Block Public Access attivo). Ci sono 2 oggetti, uno per profilo Spotify: `zawinul13` (aggiornato il 06/10/2026, 32 KB) e `87hfgkglfymd35y9spwid0rph` (23/09/2024, 47 KB). |
| **Codice della Lambda** | Nel repository: `lambda/index.js`, `lambda/store-s3.js`. |

### Risorse AWS legate a cspot4

| Risorsa | Regione | Stato / note |
|---|---|---|
| Lambda `store-s3` | eu-south-1 | **In uso**. Runtime **nodejs16.x (deprecato)**. Function URL con **AuthType NONE** e CORS `AllowOrigins: *`. Nessuna variabile d'ambiente. Ultima modifica 06/09/2024. |
| Ruolo `service-role/store-s3-role-47kf2ftq` | globale | Inline `lambda-store-s3`: `s3:*` su `spotify-user-data` e alcune azioni di account inutili (`PutAccountPublicAccessBlock`, `CreateJob`, …). Policy gestita `AWSLambdaBasicExecutionRole-7669d5f3…`. |
| Log group `/aws/lambda/store-s3` | eu-south-1 | — |
| Bucket `spotify-user-data` | eu-south-1 | Dati degli utenti (vedi sopra). |
| Bucket `spotify.andrenacci.com` | us-east-1 | Sito pubblico. Contiene anche **`.git/` (322 oggetti)**, `.vscode/`, `.gitignore`, `lambda/`, `aws-sync.bat`, `aws-refresh-cache.bat`. |
| CloudFront `E150W611M1TT5C` | globale | Alias `spotify.andrenacci.com`. Il certificato `*.andrenacci.com` è condiviso con altre 2 distribuzioni: **non va toccato**. |
| Bucket `cspot4` | us-east-1 | Versione vecchia (2018–2022): `fromgit/`, `users/`, un PDF del 2018. La bucket policy concede `s3:*` al ruolo `Cognito_cspot4poolAuth_Role`. Va probabilmente archiviato o cancellato. |
| Identity pool `cspot4pool` (`us-east-1:0882c823-…`) | us-east-1 | `AllowUnauthenticatedIdentities = true`, ma il ruolo Unauth non esiste più, quindi oggi non rilascia credenziali anonime. Ha ancora il ruolo Auth. |
| Ruolo `Cognito_cspot4poolAuth_Role` | globale | Mai usato (RoleLastUsed vuoto). |
| Policy `cspot4-regola-accesso-unauth` | globale | v5 = `s3:*` su `*`. **Non è più collegata a nulla** (0 attachment): va cancellata. |
| User pool `cspot4-up` (`us-east-1_VEJaAZifv`) | us-east-1 | Del 2018, probabilmente inutilizzato: da verificare. |
| Lambda `spotifyLambda` | us-east-1 | Runtime **nodejs6.10** (2017). **0 invocazioni negli ultimi 15 mesi**, nessun riferimento nel codice locale. È chiamata solo dalle API sotto: probabilmente un vecchio esperimento, da cancellare. |
| API Gateway REST `mySpotifyService` (`zy5rskxvdk`, stage `prod`) e `mss2` (`vnnizlt1yh`, stage `esercizio`) | us-east-1 | Del 2017, chiamano `spotifyLambda`. Le stesse considerazioni valgono anche per loro. |
| Ruolo `my-service-dev-IamRoleLambdaExecution-OBVKOOK03ZXF` | globale | È il ruolo di `spotifyLambda` (deploy con Serverless Framework del 2017). |

## 3. Problemi di sicurezza, in ordine di priorità

1. **Client secret Spotify esposto.**
   - **Problema:** il secret è in chiaro nel JS pubblico (`auth/auth.js`, `site/js/spotlib.js`) e in tutta la storia git, scaricabile dal bucket pubblico. Va considerato compromesso.
   - **Cosa fare:** ruotarlo dalla Spotify Developer Dashboard, poi passare al flusso **Authorization Code con PKCE**, che non richiede il secret nel browser. In alternativa, spostare lo scambio dei token su un backend.
   - **Non basta ruotare:** finché il secret resta nel codice del client, quello nuovo verrà esposto di nuovo.
2. **La cartella `.git/` (e altri file) è pubblica.**
   - **Problema:** chiunque può scaricare tutta la storia del codice, segreti passati compresi.
   - **Cosa fare:**
     - togliere dal bucket `.git/`, `.vscode/`, `.gitignore`, `lambda/` e i `.bat`;
     - togliere `ListBucket` pubblico;
     - meglio ancora, rendere il bucket **privato** e servirlo solo da CloudFront con **OAC**.
     - Il deploy (`aws-sync.bat`) deve escludere questi file, per esempio con `--exclude ".git/*"` oppure facendo il deploy da una cartella `dist/`.
3. **Lambda `store-s3` senza autenticazione.**
   - **Problema:** chiunque conosca l'URL (che è nel JS pubblico) può leggere e scrivere i dati di qualsiasi utente. Inoltre il **bucket arriva dall'URL**, quindi il bucket di destinazione lo sceglie il client.
   - **Cosa fare:**
     - fissare il bucket lato server;
     - autenticare la richiesta. Per esempio la Lambda riceve il token Spotify, chiama `GET /v1/me` e usa l'id restituito come chiave, così ogni utente legge e scrive **solo la propria**;
     - limitare il CORS a `https://spotify.andrenacci.com`;
     - aggiornare il runtime (nodejs16.x è deprecato).
4. **Ruolo di `store-s3` troppo ampio.** Va ridotto a `s3:GetObject` e `s3:PutObject` su `arn:aws:s3:::spotify-user-data/*`, togliendo le azioni di account.
5. **Residui Cognito.**
   - Nel codice: rimuovere `site/js/aws.js` e l'SDK AWS v2 da `index.html`. In produzione `aws.js` è ancora incluso, ma le sue funzioni non sono mai chiamate.
   - Su AWS, cancellare:
     - la policy `cspot4-regola-accesso-unauth`;
     - l'identity pool `cspot4pool` e il ruolo `Cognito_cspot4poolAuth_Role`;
     - l'user pool `cspot4-up`, se non serve;
     - la bucket policy di `cspot4`.
6. **Risorse 2017 inutilizzate.** `spotifyLambda`, le API `mySpotifyService` e `mss2`, il ruolo `my-service-dev-…` e il bucket `cspot4`: decidere se cancellarli. Prima conviene fare un backup e verificare che non servano.
7. **Librerie vecchie.**
   - **jQuery 3.1.1:** ha XSS noti nelle versioni precedenti alla 3.5.
   - **moment 2.20.1:** ha CVE ReDoS ed è in manutenzione.
   - Va aggiornato tutto ciò che è caricato da CDN, aggiungendo `integrity` (SRI) agli script esterni.
8. **Token in `localStorage`:** con il flusso PKCE il refresh token resta nel browser. Va valutata una **Content-Security-Policy** (header di risposta CloudFront) per ridurre il rischio XSS.

## 4. Stato del repository locale (`C:\prove\cspot4`)

- **Ultimo commit:** `e78b32d` del 22/09/2024 ("cassaforte").
- **Modifiche non committate:** ci sono diversi file modificati e alcuni cancellati (`auth/auth.js`, `index.html`, `site/js/*`, `site/css/the-main.less`, `site/js/main.js`).
  - Il codice locale **non coincide** con quello in produzione: per esempio l'`index.html` locale non include più `aws.js`.
  - Prima di iniziare conviene confrontare il codice locale con il bucket e fare un commit.
- **Secret nella storia git:** il secret è nella storia. Dopo averlo ruotato non è necessario riscrivere la storia, ma il repository non va reso pubblico.

## 5. Backup già esistenti (in `C:\prove\aws-manage\scripts\`)

- `backup-cspot4-2026-11-30/` contiene:
  - il ruolo Unauth cancellato e le 5 versioni della policy;
  - l'identity pool;
  - i CORS dei bucket `cspot4`, `spotify-user-data` e `spotify.andrenacci.com`;
  - un README con l'architettura.
- **Non ricreare il ruolo Unauth:** riaprirebbe a chiunque l'accesso anonimo a tutto S3.

## 6. Piano di lavoro suggerito

1. Fare commit e allineamento del repository locale; aggiungere `.gitignore` e la cartella di build.
2. Ruotare il client secret Spotify e passare a PKCE (nessun secret nel client).
3. Riscrivere `store-s3`: bucket fisso, verifica del token Spotify, chiave uguale all'id utente, CORS limitato, runtime aggiornato e ruolo minimo.
4. Sistemare l'hosting: bucket privato, CloudFront con OAC, deploy senza `.git/` né file di sviluppo, header di sicurezza (CSP, HSTS).
5. Rimuovere il codice Cognito e cancellare le risorse Cognito e quelle del 2017 non usate, dopo un backup.
6. Aggiornare le librerie e aggiungere SRI.
7. Facoltativo: infrastruttura come codice (CDK o SAM), così le risorse sono documentate e riproducibili. CDK va prima ri-bootstrappato: i `CDKToolkit` sono stati cancellati il 05/12/2026.

## 7. Vincoli e note operative

- **Profilo CLI:** nel progetto aws-manage si usa `paolo-admin`; gli script di deploy di cspot4 usano il profilo `paolo-operator` (dal 06/12/2026; il vecchio profilo `paolo` non esiste più).
- **Account sotto osservazione:** l'account è ancora seguito dopo l'incidente. Su `aws-manage` vale la regola: modifiche a IAM e risorse solo con ok esplicito dell'utente.
- **Codifica dei file JSON:** i file JSON passati alla AWS CLI con `file://` su Windows devono essere **solo ASCII**, perché la CLI li legge in cp1252.

## 8. Aggiornamento del 06/12/2026

Fatto con Claude Code (dettagli nei commit del branch `multiuser` e in `docs/SPECIFICA-ARCHITETTURA.md`):

- **Bucket del sito:** tolti `.git/` e i file di sviluppo; `aws-sync.bat` pubblica solo `index.html`, `auth/` e `site/`. Il bucket è **privato** (Block Public Access, niente website hosting), letto solo da CloudFront tramite OAC `E39SQ53UF6VTYV`; CloudFront fa redirect a https e aggiunge gli header di sicurezza (policy `cspot4-security-headers`).
- **Spotify:** login con Authorization Code + PKCE, client secret tolto dal codice e **ruotato** nella dashboard.
- **XSS** corretto (`.text()` per i dati esterni), **CSP** nel `<meta>` delle pagine e **SRI** sugli script da CDN.
- **Lambda `store-s3` v2** (Node 22): l'utente si ricava dal token Spotify, bucket fisso, nessun dato di debug, CORS limitato al dominio dell'app, concorrenza riservata 5. Ruolo ridotto a `GetObject`/`PutObject` su `spotify-user-data/*` più `ListBucket` sul bucket (tolti `s3:*` e le azioni a livello di account, tra cui `PutAccountPublicAccessBlock`). Bucket `spotify-user-data` con versioning e scadenza delle versioni vecchie a 30 giorni. Cancellato l'oggetto non più usato `87hfgkglfymd35y9spwid0rph`.
- **Cancellati**, dopo backup in `C:\prove\backup-aws\` (bucket completo in `cspot4/`, configurazioni e codice in `config/`): bucket `cspot4`, identity pool `cspot4pool`, ruolo `Cognito_cspot4poolAuth_Role`, policy `cspot4-regola-accesso-unauth` (5 versioni), Lambda `spotifyLambda`, API Gateway `mySpotifyService` e `mss2`, ruolo `my-service-dev-IamRoleLambdaExecution-OBVKOOK03ZXF`.
- **Profili CLI:** `paolo-operator` per il deploy del sito; `paolo-admin` per Lambda, IAM e configurazione (a `paolo-operator` mancano i permessi Lambda).

Restano: il log group `/aws/lambda/spotifyLambda` (20 KB, non più usato); la pulizia degli URL di redirect nella dashboard Spotify (fra cui quelli `s3-website` e CloudFront `d1r52...`, che ora non funzionano più); l'aggiornamento di jQuery e moment; i difetti D-1 … D-12 della specifica.
