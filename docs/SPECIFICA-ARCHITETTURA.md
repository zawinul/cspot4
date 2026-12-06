# CSPOT4: specifica e architettura

*Documento ricostruito il 05/12/2026 dall'analisi del codice del branch `multiuser`, con le modifiche non committate. Si affianca a `HANDOFF-cspot4-sicurezza.md`, che descrive lo stato delle risorse AWS. Non contiene segreti: dove serve, indica solo il file in cui il segreto si trova.*

---

## Indice

1. [Scopo del sistema](#1-scopo-del-sistema)
2. [Specifica funzionale](#2-specifica-funzionale)
3. [Requisiti non funzionali e vincoli](#3-requisiti-non-funzionali-e-vincoli)
4. [Architettura attuale](#4-architettura-attuale)
5. [Flussi principali](#5-flussi-principali)
6. [Modello dei dati](#6-modello-dei-dati)
7. [Backend: Lambda `store-s3`](#7-backend-lambda-store-s3)
8. [Infrastruttura e deploy](#8-infrastruttura-e-deploy)
9. [Analisi di sicurezza del codice](#9-analisi-di-sicurezza-del-codice)
10. [Difetti e debito tecnico](#10-difetti-e-debito-tecnico)
11. [Architettura obiettivo](#11-architettura-obiettivo)
12. [Piano di lavoro](#12-piano-di-lavoro)
13. [Glossario](#13-glossario)

---

## 1. Scopo del sistema

CSPOT4 è una **web app alternativa al client Spotify**, pensata soprattutto per il telefono, con pulsanti grandi e una schermata unica. **Non riproduce audio**: fa da **telecomando** di un dispositivo Spotify Connect (PC, smart speaker, app Spotify sul telefono) usando la Spotify Web API.

Il valore aggiunto rispetto al client ufficiale:

- **Riproduzione casuale "vera"** su un insieme di playlist scelte dall'utente: il client sceglie 100 brani e li invia come coda esplicita, invece di usare lo shuffle di Spotify.
- **Gestione rapida delle playlist** dal brano in ascolto: aggiungere il brano corrente a una o più playlist, toglierlo da tutte le playlist che lo contengono, metterlo in una blacklist.
- **Indicazione delle playlist** che contengono il brano in ascolto.
- **"Scaletta"**: la sequenza di brani generata dall'app, con la posizione del brano corrente.
- **Espansione album**: sostituisce il brano corrente con l'intero album, all'interno della scaletta.

È un'app personale: oggi ci sono 2 profili Spotify con dati salvati (vedi handoff, § 2). Il branch si chiama `multiuser` perché i dati in cloud sono separati per profilo.

## 2. Specifica funzionale

I requisiti sono ricostruiti dal comportamento del codice. **[Parziale]** indica una funzione implementata solo in parte o che non si comporta come previsto (dettagli al § 10).

### 2.1 Accesso

| ID | Requisito | Dove |
|---|---|---|
| RF-01 | Al primo avvio l'app apre un **popup** di login Spotify (OAuth Authorization Code). Il popup restituisce access token e refresh token alla finestra principale tramite `postMessage`. | `auth/auth.js`, `spotlib.getToken` |
| RF-02 | Ai successivi avvii l'app usa il **refresh token** salvato in `localStorage` per ottenere un nuovo access token senza interazione. | `spotlib.refreshToken` |
| RF-03 | Il token viene rinnovato in automatico quando mancano meno di 60 s alla scadenza. | `spotlib.getToken` |

Scope OAuth richiesti: `playlist-read-private`, `playlist-read-collaborative`, `playlist-modify-public`, `playlist-modify-private`, `user-library-read`, `user-library-modify`, `user-read-private`, `user-top-read`, `user-read-playback-state`, `user-modify-playback-state`.
Gli scope `user-library-*` e `user-top-read` non sono usati da nessuna funzione attiva: si possono togliere (principio del minimo privilegio).

### 2.2 Scelta del dispositivo

| ID | Requisito | Dove |
|---|---|---|
| RF-10 | All'avvio l'app legge i dispositivi Spotify Connect disponibili. | `initialize-device.js` |
| RF-11 | Con **nessun dispositivo** mostra un avviso e si ferma. | |
| RF-12 | Con **un solo dispositivo**: se è quello usato l'ultima volta (`localStorage.currDeviceId`) lo usa subito, altrimenti chiede conferma. | |
| RF-13 | Con **più dispositivi** chiede quale usare (con `prompt()` del browser), proponendo quello attivo. **[Parziale]** | |
| RF-14 | Se il dispositivo scelto non è quello attivo, gli trasferisce la riproduzione (`PUT /v1/me/player`). | |

### 2.3 Schermata principale

Struttura in `site/the-main.html`, stile in `site/css/the-main.css`.

| ID | Requisito |
|---|---|
| RF-20 | Mostra **titolo, artista, album** del brano corrente, con scorrimento automatico se il testo non entra (web component `<rotating-label>`). |
| RF-21 | Mostra la **posizione del brano nella scaletta**, se il brano ne fa parte. |
| RF-22 | Mostra l'elenco delle **playlist dell'utente che contengono il brano**. **[Parziale]** |
| RF-23 | Usa la **copertina dell'album** come sfondo della pagina. |
| RF-24 | Mostra una **barra di avanzamento** animata con tempo trascorso, percentuale e durata, e gli indicatori `P`/`!P` (in riproduzione o no) e `A`/`!A` (dispositivo attivo o no). |
| RF-25 | Un **LED rosso** in alto a sinistra segnala le chiamate HTTP in corso. Un indicatore `S` segnala il polling dello stato. |
| RF-26 | Una colonna di **messaggi temporanei** in alto a destra (3 s) mostra esiti ed errori. |
| RF-27 | Lo stato del player viene aggiornato **ogni 5 secondi** (polling di `GET /v1/me/player`) e subito dopo ogni comando. |

### 2.4 Comandi

| ID | Pulsante | Comportamento |
|---|---|---|
| RF-30 | ⏮ prev | Se il brano è oltre i 5 s torna all'inizio, altrimenti va al brano precedente. |
| RF-31 | ⏪ backward | Indietro di 5 s. |
| RF-32 | ⏸ / ▶ | Pausa o ripresa (si vede solo il pulsante pertinente). |
| RF-33 | ⏩ forward | Avanti di 5 s (fino a 1 s dalla fine). |
| RF-34 | ⏭ next | Brano successivo. Lo stesso succede **toccando l'area delle informazioni**. |
| RF-35 | Clic sulla barra | Salta alla posizione corrispondente del brano. |
| RF-36 | 🗑 delete | Trova le playlist **di proprietà dell'utente** che contengono il brano e chiede da quali toglierlo (tutte preselezionate). Passa al brano successivo e lo toglie. Se nessuna playlist lo contiene, propone di metterlo in **blacklist**. |
| RF-37 | ➕ add | Chiede a quali playlist di proprietà dell'utente aggiungere il brano corrente e lo aggiunge. |
| RF-38 | album | Inserisce nella scaletta, al posto del brano corrente, tutti i brani del suo album, e avvia la riproduzione da lì. **[Parziale]** |
| RF-39 | random | Chiede da quali playlist pescare. Raccoglie i loro brani (esclusi i file locali), li mescola, ne prende 100 a partire da un punto casuale, disattiva lo shuffle di Spotify e li invia come coda di riproduzione. Questi 100 brani diventano la **scaletta**. Il comando non si ripete prima di 5 s. |
| RF-40 | Blacklist | I brani in blacklist **dovrebbero** essere esclusi dalla riproduzione casuale. **[Non implementato]**: la blacklist viene salvata ma non viene mai consultata. |

I pulsanti delete, add e random restano disabilitati finché la sincronizzazione con Spotify non è finita.

### 2.5 Sincronizzazione e persistenza

| ID | Requisito |
|---|---|
| RF-50 | L'app tiene in locale le **playlist dell'utente e i loro brani**, e li aggiorna solo quando cambia lo `snapshot_id` della playlist. |
| RF-51 | Le playlist eliminate su Spotify spariscono anche dai dati locali. |
| RF-52 | La **cache completa** (playlist, brani, selezione, blacklist, scaletta) sta in IndexedDB del browser. |
| RF-53 | I **dati "leggeri"** (playlist senza brani, selezione, blacklist, scaletta) sono salvati **in cloud**, uno per profilo Spotify, per ritrovarli su un altro dispositivo. |
| RF-54 | I salvataggi sono raggruppati: partono 5 s dopo l'ultima modifica e solo se i dati sono cambiati. |

## 3. Requisiti non funzionali e vincoli

| ID | Requisito / vincolo |
|---|---|
| RNF-01 | **Nessuna build**: HTML, CSS e JS sono serviti così come sono. Il codice usa variabili globali e l'ordine dei `<script>` in `index.html`. |
| RNF-02 | **Browser recenti**: servono `Promise.withResolvers` (Chrome 119+, Safari 17.4+, Firefox 121+), web component con Shadow DOM e `async/await`. |
| RNF-03 | **Dispositivo principale: telefono**. Il viewport blocca lo zoom e la UI usa caratteri grandi. |
| RNF-04 | **Dipendenze da CDN**: moment 2.20.1, underscore 1.13.7, Font Awesome (kit `use.fontawesome.com`). jQuery 3.1.1 è locale. |
| RNF-05 | **Limiti Spotify Web API**: va rispettato il rate limit. Il polling a 5 s, più le chiamate ai comandi, è compatibile con un solo utente. Le app in *development mode* sono limitate agli utenti registrati nella dashboard Spotify. |
| RNF-06 | **Costo**: deve restare vicino a zero (S3 + CloudFront + una Lambda con poche invocazioni). |
| RNF-07 | **Sicurezza** (oggi **non rispettato**, vedi § 9): nessun segreto nel client, ogni utente può leggere e scrivere solo i propri dati, il sito pubblica solo i file dell'app. |

## 4. Architettura attuale

### 4.1 Vista d'insieme

```mermaid
flowchart LR
    subgraph Browser["Browser (telefono)"]
        UI["index.html + site/js/*<br/>(jQuery, globali)"]
        AUTH["auth/index.html<br/>popup OAuth"]
        LS[("localStorage<br/>token, refresh token,<br/>device id")]
        IDB[("IndexedDB cspot4v2<br/>store 'global'")]
    end

    subgraph AWS
        CF["CloudFront<br/>spotify.andrenacci.com"]
        S3SITE[("S3 spotify.andrenacci.com<br/>pubblico")]
        LAMBDA["Lambda store-s3 v2<br/>Function URL, token Spotify<br/>eu-south-1"]
        S3DATA[("S3 spotify-user-data<br/>privato")]
    end

    subgraph Spotify
        ACC["accounts.spotify.com<br/>/authorize, /api/token"]
        API["api.spotify.com/v1"]
        DEV["Dispositivo<br/>Spotify Connect"]
    end

    UI -- "GET file statici" --> CF --> S3SITE
    UI -- "window.open" --> AUTH
    AUTH -- "redirect + scambio code<br/>(PKCE, senza secret)" --> ACC
    AUTH -- "postMessage(token)<br/>solo stessa origine" --> UI
    UI -- "refresh token<br/>(PKCE, senza secret)" --> ACC
    UI -- "Bearer token" --> API
    API -. "comanda" .-> DEV
    UI <--> LS
    UI <--> IDB
    UI -- "GET/POST /bucket/idProfilo" --> LAMBDA --> S3DATA
```

### 4.2 Pagine

| File | Ruolo |
|---|---|
| `index.html` | Unica pagina dell'app. Carica librerie e moduli in ordine e contiene solo `<div class="main-container">`. |
| `auth/index.html` + `auth/auth.js` | Popup di login. Con `?__START__` redirige a Spotify; al ritorno scambia il `code` con i token e li manda alla finestra principale. |
| `site/the-main.html` | Frammento HTML della schermata principale, caricato con `$.get`. |
| `site/select-playlists.html` | Frammento della finestra di scelta playlist. |
| `site/delete-track.html` | Frammento di una vecchia finestra di cancellazione, **non più usato**. |
| `site/awstest.html` | Prova del vecchio accesso AWS via Cognito, **da eliminare** (riferisce `js/aws.js`, che non esiste più). |

### 4.3 Moduli JavaScript

I moduli sono script classici che espongono variabili globali. L'ordine di caricamento in `index.html` conta.

| Modulo | Globale esposto | Responsabilità |
|---|---|---|
| `msg.js` | `msg(html, css)` | Messaggi temporanei in alto a destra. |
| `version.js` | `CSPOT4_VERSION` | Stringa di versione mostrata all'avvio. |
| `common-utils.js` | `clone`, `now`, `scramble`, `pwait`, `Math.seed`, `singleton`, `semplifica` | Utilità. `clone` è una copia profonda via jQuery. `scramble` mescola un array con un PRNG basato su `Math.sin`. |
| `spotlib.js` | `spotlib` | **Client della Spotify Web API** e gestione dei token. Tutte le chiamate passano da `sendReq`, che aggiunge il Bearer e accende il LED. Espone circa 35 funzioni, di cui circa la metà inutilizzate. |
| `rot-label.js` | `<rotating-label>` | Web component che mostra un testo e lo fa scorrere se è troppo lungo. |
| `popup/popup.js` | `popup.alert`, `popup.confirm` | Finestre di dialogo. |
| `db2.js` | `db2` | Wrapper di IndexedDB: database `cspot4v2`, store `global`, chiave = id profilo Spotify. |
| `choose-playlist.js` | `choosePlaylists(title, playlists)` | Finestra di scelta multipla delle playlist; restituisce `{arr, ok}`. |
| `delete-track.js` | `deleteTrack(trid)` | **Non usato.** |
| `initialize-device.js` | `initializeDevice()` | Scelta e attivazione del dispositivo (§ 2.2). |
| `the-main.js` | `theMain`, `commands`, `me` | **Controller**: avvio, costruzione della pagina, comandi, rendering del brano e della barra. |
| `status-refresher.js` | `spotStatusRefresher(cb)` | Polling dello stato del player ogni 5 s, senza sovrapposizioni. |
| `cloud.js` | `cloud.read`, `cloud.write` | Client della Lambda `store-s3`. |
| `asset.js` | `asset`, `updateAssetFrom*` | **Store** dello stato applicativo, con eventi e persistenza (§ 4.4). |
| `no-sleep.js`, `my-sam-lib.js`, `libs/NoSleep.js`, `libs/jquery-1.11.2.js`, `libs/modernizr-*.js` | | **Non caricati**, residui di esperimenti. |

### 4.4 Lo store `asset`

`asset` è il centro dello stato. Tiene un oggetto privato `data` e lo espone con getter e setter:

- I **getter** restituiscono una **copia** profonda, messa in cache finché il dato non cambia (`readOnlyCopy`), così i chiamanti non possono modificare lo stato per errore.
- I **setter** copiano il valore e lanciano l'evento `db-data-changed`.
- `setStatus` lancia `play-status` e, se cambia il brano, `track-changed`.

Chi ascolta gli eventi:

| Evento | Chi ascolta | Effetto |
|---|---|---|
| `db-data-changed` | `asset.js` | Confronta i dati con l'ultimo salvataggio; se diversi, salva in IndexedDB e in cloud (con ritardo di 5 s). |
| `play-status` | `the-main.js` `onStatus` | Aggiorna pulsanti play/pausa e barra. |
| `track-changed` | `the-main.js` `updateSong` | Aggiorna titolo, artista, album, sfondo e playlist. |

```mermaid
flowchart TB
    SR["status-refresher<br/>(ogni 5 s)"] -- setStatus --> A["asset"]
    CMD["commands<br/>(the-main.js)"] -- "setScaletta, setBlacklist,<br/>setPlaylistsTracks, setSelectedPlayLists" --> A
    SYNC["updateAssetFromDB /<br/>FromCloudAndDB / FromSpotify"] -- setPlaylists... --> A
    A -- "play-status, track-changed" --> V["vista<br/>(the-main.js)"]
    A -- "db-data-changed" --> P["persistenza<br/>(debounce 5 s)"]
    P --> IDB[("IndexedDB")]
    P --> CL["cloud.write"]
```

## 5. Flussi principali

### 5.1 Avvio

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser
    participant SP as Spotify API
    participant IDB as IndexedDB
    participant L as Lambda store-s3

    B->>B: carica index.html e gli script
    Note over B: asset.js avvia subito il polling dello stato
    B->>SP: getToken (refresh token o popup)
    B->>SP: GET /v1/me (profilo)
    B->>SP: GET /v1/me/player, /devices
    B->>B: scelta dispositivo (eventuale conferma)
    B->>SP: PUT /v1/me/player (trasferimento, se serve)
    B->>IDB: get(idProfilo) → dati in cache
    B->>B: carica the-main.html e mostra il brano
    Note over B: dopo 1,5 s
    B->>L: GET /spotify-user-data/idProfilo
    B->>IDB: get(idProfilo)
    B->>B: unione cloud + IndexedDB
    B->>SP: GET /v1/me/playlists (max 50)
    loop per ogni playlist con snapshot_id cambiato
        B->>SP: GET /playlists/{id}/tracks (pagine da 100)
    end
    B->>B: abilita delete / add / random
    B-->>IDB: salvataggio (dopo 5 s)
    B-->>L: POST /spotify-user-data/idProfilo (dopo 5 s)
```

### 5.2 Autenticazione (Authorization Code + PKCE, dal 06/12/2026)

1. `spotlib.getToken` non ha un token valido in memoria. Le chiamate concorrenti condividono un'unica richiesta in corso.
2. Se `localStorage.cspot4RefreshToken` esiste, chiama `POST accounts.spotify.com/api/token` con `grant_type=refresh_token` e `client_id`, **senza secret**. Se Spotify restituisce un nuovo refresh token, lo salva. Se il refresh viene rifiutato (400/401), cancella il refresh token e passa al login.
3. Altrimenti apre il popup `auth/index.html?__START__=1`. La pagina genera `code_verifier` e `state` casuali, li tiene in `sessionStorage` e redirige a `/authorize` con `code_challenge_method=S256`.
4. Spotify torna su `auth/index.html?code=...&state=...`. La pagina controlla lo `state`, scambia il code con `client_id` e `code_verifier` e manda `{token, refresh_token, expires_in}` alla finestra principale con `postMessage(msg, location.origin)`, poi si chiude. In caso di errore manda `onTokenError` e mostra il motivo.
5. La finestra principale accetta solo messaggi con `event.origin` uguale al proprio e `event.source` uguale al popup, e salva in `localStorage` **solo** il refresh token (le vecchie chiavi `cspot4Token`/`cspot4TokenExpire` vengono cancellate).

Il client id (pubblico) sta in `auth/spotify-config.js`, condiviso da app e popup. Il vecchio client secret resta nella storia git: va **ruotato** nella dashboard Spotify dopo il deploy della versione PKCE (vedi handoff, § 3.1). Pubblicato il 06/12/2026: in produzione Spotify ha accettato senza secret anche il refresh token emesso dal vecchio flusso, quindi non è stato necessario rifare il login.

### 5.3 Riproduzione casuale (random)

1. `choosePlaylists` mostra tutte le playlist; l'utente ne sceglie alcune.
2. `asset.setSelectedPlayLists(arr)`.
3. `getSelectedTracks` unisce i brani delle playlist scelte (dalla cache `playlistsTracks`), esclusi gli URI `spotify:local:`.
4. `scramble` mescola; si prendono 100 brani consecutivi a partire da un indice casuale.
5. `setScaletta(uris)`, `PUT /me/player/shuffle?state=false`, `PUT /me/player/play` con `{uris}`.

Nota: i duplicati (stesso brano in più playlist) non vengono tolti, quindi un brano presente in più playlist ha più probabilità di uscire.

### 5.4 Unione dei dati cloud e locali

`updateAssetFromCloudAndDB` sceglie, per ogni chiave, il valore di IndexedDB se è più recente di quello in cloud, altrimenti quello in cloud. La blacklist è sempre l'**unione** delle due. Il confronto però usa il campo `lastSaved`, mentre il salvataggio scrive `lastSave`: di fatto **vince sempre il cloud** quando ha la chiave (vedi § 10).

## 6. Modello dei dati

### 6.1 Oggetto salvato in IndexedDB (`cspot4v2` / `global`)

```js
{
  id: "<id profilo Spotify>",          // chiave
  playlists: [ /* oggetti playlist di Spotify (/v1/me/playlists) + appliData: {} */ ],
  playlistsTracks: {
    "<playlistId>": {
      snapshot_id: "...",
      tracks: [ { id, name, uri, artist: "A1,A2", album } ]
    }
  },
  selectedPlayLists: [ "<playlistId>", ... ],
  blacklist: [ "<trackId>", ... ],
  scaletta: [ "spotify:track:...", ... ],   // max 100 (più gli album espansi)
  lastSave: 1733430000000                   // epoch ms
}
```

### 6.2 Oggetto salvato in cloud (`s3://spotify-user-data/<id profilo>`)

Uguale al precedente ma **senza `playlistsTracks`** e senza `id`. Oggi pesa 23–47 KB per profilo, quasi tutto per gli oggetti playlist completi (immagini, owner, URL). Basterebbe tenere `id`, `name`, `owner.id`, `snapshot_id` e `appliData`.

### 6.3 `localStorage`

| Chiave | Contenuto |
|---|---|
| `cspot4Token` | Access token (scritto solo dal flusso popup). |
| `cspot4RefreshToken` | Refresh token. **Dato sensibile**: chi lo legge controlla l'account Spotify. |
| `cspot4TokenExpire` | Scadenza dell'access token, in epoch ms. |
| `currDeviceId` | Ultimo dispositivo usato. |

## 7. Backend: Lambda `store-s3` (v2, dal 06/12/2026)

Codice: `lambda/index.mjs`, un solo file senza dipendenze (runtime `nodejs22.x`, `@aws-sdk/client-s3` v3 incluso nel runtime). Esposta con **Function URL** in eu-south-1. La URL non ha autenticazione AWS (`AuthType NONE`): l'autenticazione la fa la Lambda con il token Spotify.

### 7.1 Contratto

| Metodo | Path | Header | Effetto | Risposta |
|---|---|---|---|---|
| `GET` | `/me/data` | `Authorization: Bearer <access token Spotify>` | Legge `s3://spotify-user-data/<id Spotify>` | 200 con il JSON salvato; 404 se non c'è |
| `PUT` | `/me/data` | idem, `Content-Type: application/json` | Valida (oggetto JSON, max 1 MB) e salva | 204 |
| altro | | | | 404 (path) o 405 (metodo) |

Errori: 401 token mancante o non valido, 400 JSON non valido, 413 troppo grande, 502 Spotify non risponde, 500 errore interno. Le risposte non contengono mai dati di debug; nei log va solo il messaggio d'errore, mai header, token o body.

- **Chi è l'utente lo decide la Lambda**: chiama `GET https://api.spotify.com/v1/me` con il token ricevuto e usa l'`id` restituito come chiave. L'associazione hash(token) → id resta in memoria 5 minuti.
- **Bucket fisso** nella variabile d'ambiente `BUCKET=spotify-user-data`.
- **CORS** (configurato sulla Function URL, che gestisce anche il preflight): origini `https://spotify.andrenacci.com` e `http://127.0.0.1:8080`, metodi `GET` e `PUT`, header `authorization` e `content-type`.
- **Ruolo** `store-s3-role-47kf2ftq`: policy inline `lambda-store-s3` con `s3:GetObject`/`s3:PutObject` su `spotify-user-data/*` e `s3:ListBucket` sul bucket (serve a S3 per rispondere "non esiste" invece di "accesso negato"), più la policy standard dei log.
- **Concorrenza riservata**: 5. Timeout 10 s, memoria 128 MB.
- **Bucket `spotify-user-data`**: privato, **versioning attivo**, le versioni vecchie e gli oggetti cancellati spariscono dopo 30 giorni.

### 7.2 Deploy

A mano, con il profilo `paolo-admin` (il profilo `paolo-operator` non ha i permessi Lambda necessari):

```
zip con il solo index.mjs
aws lambda update-function-code --function-name store-s3 --zip-file fileb://store-s3-v2.zip --region eu-south-1 --profile paolo-admin
```

### 7.3 Storia

Fino al 06/12/2026 la Lambda (Node 16, `aws-sdk` v2) prendeva bucket e chiave dall'URL (`/<bucket>/<id>`), senza autenticazione e con CORS `*`, e rispondeva con l'intero `event` come oggetto di debug. Il ruolo aveva `s3:*` sul bucket e alcune azioni a livello di account, tra cui `s3:PutAccountPublicAccessBlock`. Il passaggio alla v2 non ha richiesto migrazione dei dati: le chiavi sono sempre gli id Spotify. L'oggetto `87hfgkglfymd35y9spwid0rph` (2024, non più usato) è stato cancellato.

## 8. Infrastruttura e deploy

Il dettaglio delle risorse AWS è nell'handoff (§ 2). In sintesi:

| Elemento | Oggi |
|---|---|
| Hosting | Dal 06/12/2026: bucket S3 **privato** (Block Public Access attivo, niente website hosting) letto solo da CloudFront tramite **OAC** `E39SQ53UF6VTYV`; CloudFront `E150W611M1TT5C` con redirect da http a https e response headers policy `cspot4-security-headers` (HSTS 1 anno, `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`). La CSP è nel `<meta>` delle pagine. Dominio `spotify.andrenacci.com`. |
| Deploy | `aws-sync.bat` (corretto il 06/12/2026): copia `index.html` e sincronizza con `--delete` solo `auth/` e `site/` (esclusi `*.less`, `idee.txt`, `awstest.html`). Prima pubblicava l'intera radice del repository. |
| Invalidazione | `aws-refresh-cache.bat`: invalida `/*` su CloudFront. |
| Lambda | Aggiornata a mano dalla console (nessuno script nel repository). |
| Ambiente locale | Nessuno documentato. Serve un server HTTP statico, perché i frammenti HTML si caricano con `$.get` e il redirect OAuth richiede un URL registrato nella dashboard Spotify. |
| Versionamento | Git, remote GitHub `zawinul/cspot4`, branch di lavoro `multiuser`, molti branch storici (`dev`, `prod`, `mobx`, `sam`, `vanilla`, `webcomponent`, ...). |

## 9. Analisi di sicurezza del codice

Questa sezione completa l'handoff con quanto emerso dalla lettura del codice. Ordine: dal più urgente.

### S-1. Token GitHub nel remote git (MEDIO, nuovo)

- **Problema:** l'URL del remote `origin` nel `.git/config` **locale** contiene un **Personal Access Token GitHub** (`https://ghp_...@github.com/...`).
- **Esposizione verificata il 06/12/2026:** la copia di `.git/` che era nel bucket pubblico (322 oggetti, caricata il 13/03/2023) **non conteneva il token**: il suo `config` ha il remote senza credenziali e nessun file conteneva stringhe `ghp_`/`github_pat_`. Il token sembra quindi solo sul disco locale.
- **Impatto potenziale:** a seconda degli scope, accesso in lettura e scrittura a **tutti** i repository dell'account GitHub.
- **Cosa fare:**
  1. togliere il token dal remote: `git remote set-url origin https://github.com/zawinul/cspot4.git` e usare Git Credential Manager o `gh auth`;
  2. per prudenza revocarlo da GitHub → Settings → Developer settings → Personal access tokens.
- **Da verificare:** se il repository GitHub è pubblico, anche il client secret Spotify è pubblico da anni (è in tutta la storia).

### S-2. Client secret Spotify nel client (CRITICO, noto; **risolto 06/12/2026**)

Vedi handoff § 3.1. Il 06/12/2026 il flusso è stato sostituito con **Authorization Code + PKCE** (§ 5.2) e il secret è stato tolto dal codice. Pubblicato lo stesso giorno; poi il secret è stato **ruotato** nella dashboard Spotify, quindi il valore rimasto nella storia git non è più valido.

### S-3. Lambda senza autenticazione, bucket scelto dal client (ALTO, noto; **risolto 06/12/2026**)

Vedi handoff § 3.3. In più, dalla lettura del codice:

- le risposte di debug **restituiscono l'intero `event`** al chiamante (header, IP, body);
- la chiave è l'id profilo Spotify, che è pubblico: chiunque conosca l'id di un utente può leggere e sovrascrivere i suoi dati.

**Risolto il 06/12/2026** con la Lambda v2 (§ 7): l'utente viene ricavato dal token Spotify, bucket fisso, nessun dato di debug, CORS limitato al dominio dell'app, ruolo ridotto al minimo, concorrenza massima 5, versioning sul bucket.

### S-4. File di sviluppo pubblicati (ALTO, noto)

Vedi handoff § 3.2. Lo script di deploy va cambiato in modo da pubblicare **solo** `index.html`, `auth/` e `site/` (meglio ancora una cartella `dist/` prodotta da uno script), La `.git/` è stata **cancellata dal bucket il 06/12/2026** (il bucket non ha versioning, quindi la cancellazione è definitiva), con invalidazione CloudFront di `/.git/*`. Lo stesso giorno sono stati tolti `.vscode/`, `.gitignore`, `lambda/` e i `.bat`; dalla bucket policy è stato tolto il `ListBucket` pubblico; `aws-sync.bat` ora pubblica solo `index.html`, `auth/` e `site/` (con `--delete`). Il 06/12/2026 il bucket è diventato privato, letto solo da CloudFront con OAC (§ 8). **Risolto.**

### S-5. XSS da nomi di brani e playlist (ALTO, nuovo; **corretto 06/12/2026**, CSP da fare)

Testi che arrivano da Spotify finiscono nel DOM **come HTML**:

- `rot-label.js:67`: `$('<div class="sub">' + txt + '</div>')`, dove `txt` è titolo, artista, album o elenco di playlist;
- `msg.js:7`: `.html(html)`, chiamato con `'update ' + sList.name`, `'removed from ' + pl.name`, `'aggiunta a ' + pl.name` e con i nomi dei brani dell'album (`the-main.js:252`).

I nomi delle playlist sono scelti da chiunque le crei, e l'app elenca anche le playlist seguite di altri utenti. Una playlist pubblica chiamata `<img src=x onerror=...>`, seguita dall'utente, **esegue codice nella pagina**. Quel codice può leggere il refresh token da `localStorage` e mandarlo fuori.

**Cosa fare:** usare `.text()` o `textContent` ovunque compaia un dato esterno; aggiungere una Content-Security-Policy (`script-src 'self'` più i CDN con SRI) come seconda difesa.

**Corretto il 06/12/2026:** `rot-label.js` (anche la copia usata per lo scorrimento) e `msg.js` usano `.text()`. Verificato nel browser con un nome contenente `<img onerror=...>`: viene mostrato come testo e il codice non parte. Le altre chiamate a `.html()` caricano solo frammenti HTML dell'app stessa; `popup.js` usava già `.text()`. Resta da fare la CSP.

### S-6. `postMessage` senza controllo di origine (MEDIO, nuovo)

- `auth/auth.js` manda i token con `postMessage(..., "*")`: se la finestra che ha aperto il popup non è l'app (per esempio una pagina di terzi che apre `auth/index.html`), riceve i token.
- `spotlib.getToken` accetta il primo messaggio che arriva **da qualsiasi origine** e lo salva come token.

**Corretto il 06/12/2026:** destinazione `location.origin`, controllo di `event.origin` e `event.source` nel ricevente. Il popup è stato mantenuto per non perdere lo stato della pagina principale.

### S-7. `state` OAuth fisso (MEDIO, nuovo)

`state=jumpback` è costante e non viene verificato al ritorno: non protegge da CSRF sul login. **Corretto il 06/12/2026:** `state` casuale, salvato in `sessionStorage` e controllato al ritorno.

### S-8. Refresh token in `localStorage` (MEDIO, noto)

Vedi handoff § 3.8. È accettabile solo insieme a S-5 risolto e a una CSP. Spotify con PKCE **ruota** i refresh token: il nuovo refresh token restituito va salvato (fatto il 06/12/2026). L'access token non viene più salvato in `localStorage`.

### S-9. Librerie e CDN (BASSO-MEDIO, noto)

jQuery 3.1.1 (XSS noti prima della 3.5), moment 2.20.1 (ReDoS), kit Font Awesome del 2017 caricato come script da un dominio terzo. Nessuno script esterno ha `integrity`.

**06/12/2026, in parte risolto:**
- tutti gli script e i CSS da CDN hanno `integrity` (SHA-384) e `crossorigin`;
- il kit Font Awesome è stato sostituito con il CSS statico di Font Awesome 4.7 da cdnjs;
- **Content-Security-Policy** come `<meta>` in `index.html` (script solo dal sito e dai due CDN; richieste solo verso Spotify e la Lambda; immagini dal sito e da Spotify) e, più restrittiva, in `auth/index.html`. Il gestore `onload="init()"` del popup è stato tolto, perché la CSP blocca gli script inline.

Restano: aggiornare jQuery e moment; spostare la CSP in un header di CloudFront (il `<meta>` non supporta `frame-ancestors`); gli stili inline richiedono ancora `'unsafe-inline'` in `style-src`.

### S-10. Codice di debug in produzione (BASSO)

`debugger;` in `auth/auth.js:16`, `the-main.js:58,299`, `delete-track.js:21`. I log in console riportano URL e dati delle chiamate, e `auth.js` stampa in console l'intera risposta del token.

## 10. Difetti e debito tecnico

### 10.1 Difetti funzionali

| # | Dove | Problema | Effetto |
|---|---|---|---|
| D-1 | `index.html:40` | Include `site/js/visible-timeout.js`, che è stato cancellato. `popup.alert` con timeout chiama `visibleTimeout`, che non esiste più. | 404 a ogni caricamento; errore se si usa `popup.alert(txt, timeout)`. |
| D-2 | `asset.js:345,349` | `updateAssetFromDB` assegna `asset.selectedPlayLists` e `asset.scaletta` come proprietà dell'oggetto, invece di usare i setter. | Selezione e scaletta da IndexedDB vengono ignorate al primo caricamento (le recupera poi l'unione con il cloud). |
| D-3 | `the-main.js:253,271` | Il comando album legge e scrive `asset.scaletta` invece di `getScaletta()`/`setScaletta()`. | Il comando album parte sempre da una scaletta vuota: la posizione si perde e la scaletta non viene salvata. |
| D-4 | `asset.js:311-316` | L'unione cloud/DB confronta `lastSaved`, ma il campo salvato è `lastSave`. | Vince sempre il cloud: modifiche locali non ancora salvate in cloud possono andare perse. |
| D-5 | `the-main.js:102` | Senza playlist, il testo viene impostato su `.playlist` invece che su `.playlist .testo`. | Resta visibile l'elenco di playlist del brano precedente. |
| D-6 | RF-40 | La blacklist non è mai usata in `getSelectedTracks`. | I brani in blacklist continuano a uscire nel random. |
| D-7 | `spotlib.js:148` | `/v1/me/playlists` con `limit=50` senza paginazione. | Le playlist oltre la cinquantesima non vengono viste e vengono **tolte** dai dati salvati. |
| D-8 | ~~`initialize-device.js:43,50`~~ **Risolto 06/12/2026**: controllo su `curdev`, scelta annullata o non valida = rinuncia, e in `the-main.js` l'app parte anche senza device. | Con più dispositivi e nessuno attivo, `curdev.id` dà errore; `ko()` non esiste. | L'avvio si blocca. |
| D-9 | `the-main.js:415` | `status.device.name` letto prima di controllare che `device` esista. | Eccezione nel listener di stato. |
| D-10 | ~~`spotlib.js:528-573`~~ **Risolto 06/12/2026 (PKCE)**. | Nessuna protezione dalle chiamate concorrenti a `getToken`: con il token scaduto, più chiamate fanno più refresh in parallelo e, senza refresh token, aprono più popup. Il popup, aperto fuori da un clic, può essere bloccato dal browser. | Login instabile; refresh duplicati. |
| D-11 | ~~`spotlib.js:625-647`~~ **Risolto 06/12/2026 (PKCE)**. | Se il refresh fallisce (token revocato), la risposta non viene gestita e il refresh token non valido resta in `localStorage`. | A ogni avvio si riprova un refresh destinato a fallire. |
| D-12 | `choose-playlist.js` | La selezione precedente non viene proposta (`selectedPlaylists` letto ma non usato). | Bisogna riselezionare le playlist ogni volta. |
| D-13 | ~~`lambda/index.js`~~ **Risolto 06/12/2026 (Lambda v2)**. | Oggetto mancante → risposta di debug invece di 404. | Il client riceve un oggetto estraneo come "dati utente". |

### 10.2 Debito tecnico

- **Variabili globali implicite**: `plid`, `tr`, `t` (`the-main.js`), `mempl`, `changed`, `clouddata` (`asset.js`), `objectStore` (`db2.js`). Basta un `"use strict"` o un modulo ES per trasformarle in errori.
- **Codice morto in `spotlib.js`**: `OLD_getToken`, `patchReq`, `getPlaylistIds` e `getPlaylistById`/`getPlaylistByName` (non funzionano più: usano `spotlib.playlists.items`, che ora è un array), `getRecommendations` (URL sbagliato), `getFeaturedPlaylists`, `getGenres`, `getCategories`, `getTopArtists`/`getTopTracks`, `getQueue`, `addToQueue`, `getTrackById`/`getTracksById`, `setPlaylistTracks`. Alcuni endpoint (featured playlists, recommendations, generi) sono stati chiusi da Spotify alle app nuove a fine 2024.
- **File non usati**: `delete-track.js`/`.html`, `my-sam-lib.js`, `no-sleep.js`, `libs/NoSleep.js`, `libs/jquery-1.11.2.js`, `libs/modernizr-*.js`, `awstest.html`, `css/index.css`/`main.css` (da verificare), `popup.less`, `idee.txt`.
- **Endpoint Spotify vecchi**: `/v1/users/{id}/playlists/{pid}/tracks` va sostituito con `/v1/playlists/{pid}/tracks` (o con l'endpoint attuale indicato dalla documentazione Spotify). `escape()` va sostituito con `encodeURIComponent()`.
- **Misto di stili asincroni**: `$.Deferred`, `Promise` e `async/await` insieme. `sendReq` avvolge `$.ajax` a mano: si può usare `fetch`.
- **Dialoghi nativi** (`alert`, `confirm`, `prompt`) misti a `popup.*`: brutti su mobile e bloccanti.
- **Nessun test, nessun linter, nessun `package.json`**.
- **`.gitignore`** copiato da un progetto Java/Swagger: non c'entra niente con questo repository.
- **Stato del repository**: 20 file modificati o cancellati non committati sul branch `multiuser`; versione dichiarata `"29 sel playlists"`.

## 11. Architettura obiettivo

L'obiettivo è **cambiare il meno possibile la UI** e rifare le parti che toccano la sicurezza.

```mermaid
flowchart LR
    subgraph Browser
        UI["App (stessa UI)<br/>CSP, niente innerHTML<br/>con dati esterni"]
        LS[("localStorage<br/>token PKCE")]
        IDB[("IndexedDB")]
    end
    subgraph AWS
        CF["CloudFront + OAC<br/>header: CSP, HSTS,<br/>X-Content-Type-Options"]
        S3SITE[("S3 sito<br/>PRIVATO<br/>solo dist/")]
        LAMBDA["Lambda store-s3 v2<br/>Node 22, SDK v3<br/>CORS = dominio app"]
        S3DATA[("S3 spotify-user-data")]
    end
    subgraph Spotify
        ACC["accounts.spotify.com"]
        API["api.spotify.com"]
    end
    UI --> CF --> S3SITE
    UI -- "Authorization Code + PKCE<br/>(nessun secret)" --> ACC
    UI -- Bearer --> API
    UI -- "GET/PUT /me/data<br/>Authorization: Bearer &lt;token Spotify&gt;" --> LAMBDA
    LAMBDA -- "GET /v1/me → id" --> API
    LAMBDA -- "Get/PutObject<br/>key = id verificato" --> S3DATA
```

### 11.1 Autenticazione con PKCE

- Il client genera `code_verifier` (casuale, 64 caratteri) e `code_challenge = BASE64URL(SHA256(verifier))`, li salva in `sessionStorage` insieme a uno `state` casuale.
- Redirect **nella stessa finestra** (niente popup e niente `postMessage`) verso `/authorize?response_type=code&code_challenge_method=S256&...`.
- Al ritorno: controllo dello `state`, poi `POST /api/token` con `client_id`, `code`, `code_verifier` e **nessun secret**.
- Refresh con `grant_type=refresh_token&client_id=...`, salvando il **nuovo** refresh token se Spotify ne restituisce uno.
- Un'unica promessa di refresh condivisa (risolve D-10).
- Scope ridotti a quelli usati: `playlist-read-private`, `playlist-read-collaborative`, `playlist-modify-public`, `playlist-modify-private`, `user-read-playback-state`, `user-modify-playback-state` (`user-read-private` solo se serve il paese).

### 11.2 Nuovo contratto della Lambda

| Metodo | Path | Header | Effetto |
|---|---|---|---|
| `GET` | `/me/data` | `Authorization: Bearer <access token Spotify>` | 200 con il JSON salvato, 404 se non esiste. |
| `PUT` | `/me/data` | idem, `Content-Type: application/json` | Valida il JSON (dimensione massima, es. 256 KB) e salva. 204. |
| `OPTIONS` | | | Preflight CORS. |

- La Lambda chiama `GET https://api.spotify.com/v1/me` con il token ricevuto e usa l'`id` restituito come chiave. Si può tenere in memoria per qualche minuto l'associazione hash(token) → id, per non chiamare Spotify a ogni richiesta.
- Bucket fisso in variabile d'ambiente. Ruolo IAM ridotto a `s3:GetObject` e `s3:PutObject` su `arn:aws:s3:::spotify-user-data/*`.
- CORS solo per `https://spotify.andrenacci.com` (e l'origine di sviluppo locale, se serve).
- Errori con codici HTTP veri e nessun dato di debug nella risposta.
- Facoltativo: un limite di concorrenza riservata (es. 5) contro abusi e costi.

### 11.3 Hosting e deploy

- Lo script di build copia in `dist/` solo `index.html`, `auth/` e i file di `site/` effettivamente usati; il deploy fa `aws s3 sync dist/ s3://... --delete`.
- Il bucket diventa privato, leggibile solo da CloudFront con OAC; si tolgono il website hosting pubblico e `ListBucket`.
- Una Response Headers Policy di CloudFront aggiunge `Content-Security-Policy`, `Strict-Transport-Security`, `X-Content-Type-Options`, `Referrer-Policy`.
- Facoltativo: infrastruttura come codice (SAM o CDK) per Lambda, bucket, OAC e header.

### 11.4 Pulizia del client

- Togliere jQuery 1.11, i file morti e le funzioni morte di `spotlib`.
- Aggiornare jQuery (3.7.x) oppure toglierlo un po' alla volta; sostituire moment con `Intl`/funzioni minime (serve solo `mm:ss`).
- Servire Font Awesome in locale, o sostituirlo con SVG inline.
- `"use strict"` in tutti i file.

## 12. Piano di lavoro

L'ordine segue il rischio. Le azioni sull'account AWS richiedono sempre l'ok esplicito dell'utente (vedi handoff § 7).

| Fase | Attività | Risolve |
|---|---|---|
| **0. Emergenza** | Revocare il PAT GitHub e togliere il token dal remote. Verificare se il repository GitHub è pubblico. Cancellare dal bucket `.git/`, `.vscode/`, `lambda/`, `.bat`, `.gitignore`, `docs/`, gli handoff. Ruotare il client secret Spotify (l'app si rompe finché non c'è PKCE: farlo insieme alla fase 2, oppure accettare il fermo). | S-1, S-4, S-2 (in parte) |
| **1. Ripresa del repository** | Commit dello stato attuale di `multiuser`; `.gitignore` adeguato; server locale di sviluppo; script di build verso `dist/`. | debito |
| **2. PKCE** | Nuovo modulo di autenticazione, rimozione del secret, `state` casuale, controllo dell'origine, scope ridotti. **Fatto il 06/12/2026.** | S-2, S-6, S-7, S-8, D-10, D-11 |
| **3. XSS** | `.text()` al posto di `.html()` con dati esterni (`msg`, `rot-label`). **Fatto il 06/12/2026.** | S-5 |
| **4. Lambda v2** | Nuovo contratto, verifica del token, bucket fisso, Node 22 + SDK v3, ruolo minimo, CORS limitato. Migrazione dei 2 oggetti esistenti (stessa chiave = id profilo, quindi nessuna migrazione dei dati). **Fatto il 06/12/2026.** | S-3, D-13 |
| **5. Hosting** | OAC, bucket privato, header di sicurezza, CSP. **Fatto il 06/12/2026.** | S-4, S-8, S-9 |
| **6. Pulizia AWS** | Risorse Cognito e quelle del 2017 (handoff § 3.5–3.6), dopo backup. **Fatto il 06/12/2026** (backup in `C:\prove\backup-aws\`). | handoff |
| **7. Difetti e debito** | D-1 … D-12, codice morto, librerie. | § 10 |

## 13. Glossario

| Termine | Significato |
|---|---|
| **Scaletta** | La sequenza di URI di brani generata dal comando random (ed eventualmente espansa dal comando album), inviata a Spotify come coda. |
| **Blacklist** | Elenco di id di brani da non riproporre nel random (oggi non applicato). |
| **Asset** | Lo store centrale dello stato applicativo (`asset.js`). |
| **Snapshot id** | Identificativo di versione di una playlist Spotify: cambia a ogni modifica dei brani. |
| **Dispositivo / device** | Un player Spotify Connect comandato dall'app. |
| **PKCE** | *Proof Key for Code Exchange*: variante del flusso OAuth Authorization Code per client pubblici, che non richiede un client secret. |
| **OAC** | *Origin Access Control*: permette a CloudFront di leggere da un bucket S3 privato. |
| **Function URL** | Endpoint HTTPS diretto di una Lambda, senza API Gateway. |
