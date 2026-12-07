# uCSPOT4: specifica e architettura

*Descrive il sistema **com'è oggi** (aggiornato al 06/12/2026, branch `multiuser`). La storia degli interventi è in `STORIA.md`; l'incidente di sicurezza AWS che ha avviato la ripresa del progetto è in `../HANDOFF-cspot4-sicurezza.md`. Il documento non contiene segreti.*

---

## Indice

1. [Scopo](#1-scopo)
2. [Specifica funzionale](#2-specifica-funzionale)
3. [Requisiti non funzionali e vincoli](#3-requisiti-non-funzionali-e-vincoli)
4. [Architettura](#4-architettura)
5. [Flussi principali](#5-flussi-principali)
6. [Modello dei dati](#6-modello-dei-dati)
7. [Backend: Lambda `store-s3`](#7-backend-lambda-store-s3)
8. [Infrastruttura e deploy](#8-infrastruttura-e-deploy)
9. [Sicurezza](#9-sicurezza)
10. [Difetti noti e debito tecnico](#10-difetti-noti-e-debito-tecnico)
11. [Glossario](#11-glossario)

---

## 1. Scopo

CSPOT4 è una **web app alternativa al client Spotify**, pensata soprattutto per il telefono, con pulsanti grandi e una schermata unica. **Non riproduce audio**: fa da **telecomando** di un dispositivo Spotify Connect (PC, smart speaker, app Spotify sul telefono) usando la Spotify Web API.

Cosa offre in più rispetto al client ufficiale:

- **Riproduzione casuale "vera"** su un insieme di playlist scelte dall'utente: l'app sceglie 100 brani e li invia come coda esplicita, invece di usare lo shuffle di Spotify.
- **Gestione rapida delle playlist** dal brano in ascolto: aggiungerlo a una o più playlist, toglierlo da tutte quelle che lo contengono, metterlo in una blacklist.
- **Indicazione delle playlist** che contengono il brano in ascolto.
- **"Scaletta"**: la sequenza di brani generata dall'app, con la posizione del brano corrente.
- **Espansione album**: sostituisce il brano corrente con l'intero album, dentro la scaletta.

È un'app personale, con un solo profilo Spotify che ha dati salvati. I dati in cloud sono separati per profilo (da qui il nome del branch `multiuser`).

## 2. Specifica funzionale

Requisiti ricostruiti dal comportamento del codice. **[Parziale]** indica una funzione che non si comporta come previsto (dettagli al § 10).

### 2.1 Accesso

| ID    | Requisito                                                                                            | Dove                               |
| ----- | ---------------------------------------------------------------------------------------------------- | ---------------------------------- |
| RF-01 | Senza un refresh token valido, l'app apre un **popup** di login Spotify (Authorization Code + PKCE). Il popup restituisce i token alla finestra principale con `postMessage`. | `auth/auth.js`, `spotlib.getToken` |
| RF-02 | Con un refresh token in `localStorage`, l'app ottiene un nuovo access token senza interazione.       | `spotlib.refreshToken`             |
| RF-03 | Il token viene rinnovato in automatico quando mancano meno di 60 s alla scadenza.                    | `spotlib.getToken`                 |

Scope OAuth richiesti: `playlist-read-private`, `playlist-read-collaborative`, `playlist-modify-public`, `playlist-modify-private`, `user-library-read`, `user-library-modify`, `user-read-private`, `user-top-read`, `user-read-playback-state`, `user-modify-playback-state`. Gli scope `user-library-*` e `user-top-read` non sono usati da nessuna funzione attiva.

### 2.2 Scelta del dispositivo

| ID    | Requisito                                                                                            | Dove                                  |
| ----- | ---------------------------------------------------------------------------------------------------- | ------------------------------------- |
| RF-10 | All'avvio l'app legge i dispositivi Spotify Connect disponibili.                                     | `initialize-device.js`                |
| RF-11 | Con **nessun dispositivo** mostra un avviso; l'app parte comunque, e lo stato si aggiorna quando un dispositivo diventa attivo. | `initialize-device.js`, `the-main.js` |
| RF-12 | Con **un solo dispositivo**: se è quello usato l'ultima volta (`localStorage.currDeviceId`) lo usa subito, altrimenti chiede conferma. |                                       |
| RF-13 | Con **più dispositivi** chiede quale usare con `prompt()`, proponendo quello attivo. Se la scelta è annullata o non valida, l'app parte senza attivare un dispositivo. |                                       |
| RF-14 | Se il dispositivo scelto non è quello attivo, gli trasferisce la riproduzione (`PUT /v1/me/player`). |                                       |

### 2.3 Schermata principale

Struttura in `site/the-main.html`, stile in `site/css/the-main.css`.

| ID    | Requisito                                                                                            |
| ----- | ---------------------------------------------------------------------------------------------------- |
| RF-20 | Mostra **titolo, artista, album** del brano corrente, con scorrimento automatico se il testo non entra (web component `<rotating-label>`). |
| RF-21 | Mostra la **posizione del brano nella scaletta**, se il brano ne fa parte.                           |
| RF-22 | Mostra l'elenco delle **playlist dell'utente che contengono il brano**. **[Parziale]**               |
| RF-23 | Usa la **copertina dell'album** come sfondo della pagina.                                            |
| RF-24 | Mostra una **barra di avanzamento** con tempo trascorso, percentuale e durata, e gli indicatori `P`/`!P` (in riproduzione o no) e `A`/`!A` (dispositivo attivo o no). |
| RF-25 | Un **LED rosso** in alto a sinistra segnala le chiamate HTTP in corso; un indicatore `S` segnala il polling dello stato. |
| RF-26 | Una colonna di **messaggi temporanei** in alto a destra (3 s) mostra esiti ed errori.                |
| RF-27 | Lo stato del player viene aggiornato **ogni 5 secondi** (`GET /v1/me/player`) e subito dopo ogni comando. |

### 2.4 Comandi

| ID    | Pulsante         | Comportamento                                                                                        |
| ----- | ---------------- | ---------------------------------------------------------------------------------------------------- |
| RF-30 | ⏮ prev          | Se il brano è oltre i 5 s torna all'inizio, altrimenti va al brano precedente.                       |
| RF-31 | ⏪ backward      | Indietro di 5 s.                                                                                     |
| RF-32 | ⏸ / ▶          | Pausa o ripresa (si vede solo il pulsante pertinente).                                               |
| RF-33 | ⏩ forward       | Avanti di 5 s (fino a 1 s dalla fine).                                                               |
| RF-34 | ⏭ next          | Brano successivo. Lo stesso succede **toccando l'area delle informazioni**.                          |
| RF-35 | Clic sulla barra | Salta alla posizione corrispondente del brano.                                                       |
| RF-36 | 🗑 delete       | Trova le playlist **di proprietà dell'utente** che contengono il brano e chiede da quali toglierlo (tutte preselezionate). Passa al brano successivo e lo toglie. Se nessuna playlist lo contiene, propone di metterlo in **blacklist**. |
| RF-37 | ➕ add           | Chiede a quali playlist di proprietà dell'utente aggiungere il brano corrente e lo aggiunge.         |
| RF-38 | album            | Inserisce nella scaletta, al posto del brano corrente, tutti i brani del suo album, e avvia la riproduzione da lì. **[Parziale]** |
| RF-39 | random           | Chiede da quali playlist pescare. Raccoglie i loro brani (esclusi i file locali), li mescola, ne prende 100 a partire da un punto casuale, disattiva lo shuffle di Spotify e li invia come coda. Questi 100 brani diventano la **scaletta**. Il comando non si ripete prima di 5 s. |
| RF-40 | Blacklist        | I brani in blacklist **dovrebbero** essere esclusi dal random. **[Non implementato]**: la blacklist viene salvata ma non è mai consultata. |

I pulsanti delete, add e random restano disabilitati finché la sincronizzazione con Spotify non è finita.

### 2.5 Sincronizzazione e persistenza

| ID    | Requisito                                                                                            |
| ----- | ---------------------------------------------------------------------------------------------------- |
| RF-50 | L'app tiene in locale le **playlist dell'utente e i loro brani**, e li aggiorna solo quando cambia lo `snapshot_id` della playlist. |
| RF-51 | Le playlist eliminate su Spotify spariscono anche dai dati locali.                                   |
| RF-52 | La **cache completa** (playlist, brani, selezione, blacklist, scaletta) sta nell'IndexedDB del browser. |
| RF-53 | I **dati "leggeri"** (playlist senza brani, selezione, blacklist, scaletta) sono salvati **in cloud**, uno per profilo Spotify, per ritrovarli su un altro dispositivo. Se il cloud non risponde, l'app continua con i dati locali e avvisa quando un salvataggio fallisce. |
| RF-54 | I salvataggi sono raggruppati: partono 5 s dopo l'ultima modifica e solo se i dati sono cambiati.    |

## 3. Requisiti non funzionali e vincoli

| ID     | Requisito / vincolo                                                                                  |
| ------ | ---------------------------------------------------------------------------------------------------- |
| RNF-01 | **Nessuna build**: HTML, CSS e JS sono serviti così come sono. Il codice usa variabili globali e l'ordine dei `<script>` in `index.html`. |
| RNF-02 | **Browser recenti**: servono `Promise.withResolvers` (Chrome 119+, Safari 17.4+, Firefox 121+), web component con Shadow DOM, `async/await`, Web Crypto (`crypto.subtle`, quindi https o `127.0.0.1`). |
| RNF-03 | **Dispositivo principale: telefono**. Il viewport blocca lo zoom e la UI usa caratteri grandi.       |
| RNF-04 | **Dipendenze**: jQuery 3.1.1 locale; da CDN, con `integrity`, moment 2.20.1 (+ locale `it`) e Font Awesome 4.7 CSS da cdnjs, underscore 1.13.7 da jsdelivr. |
| RNF-05 | **Limiti Spotify Web API**: polling a 5 s più i comandi, compatibile con un solo utente. L'app Spotify ("prima_prova") è in *development mode*: la usano solo gli utenti registrati nella dashboard. |
| RNF-06 | **Costo** vicino a zero: S3, CloudFront e una Lambda con poche invocazioni.                          |
| RNF-07 | **Sicurezza**: nessun segreto nel client; ogni utente legge e scrive solo i propri dati; il sito pubblica solo i file dell'app (§ 9). |

## 4. Architettura

### 4.1 Vista d'insieme

```mermaid
flowchart LR
    subgraph Browser["Browser (telefono)"]
        UI["index.html + site/js/*<br/>(jQuery, globali, CSP)"]
        AUTH["auth/index.html<br/>popup OAuth PKCE"]
        LS[("localStorage<br/>refresh token, device id")]
        IDB[("IndexedDB cspot4v2<br/>store 'global'")]
    end

    subgraph AWS
        CF["CloudFront<br/>spotify.andrenacci.com<br/>https + header di sicurezza"]
        S3SITE[("S3 spotify.andrenacci.com<br/>privato, solo via OAC")]
        LAMBDA["Lambda store-s3<br/>Function URL<br/>eu-south-1"]
        S3DATA[("S3 spotify-user-data<br/>privato, versioning")]
    end

    subgraph Spotify
        ACC["accounts.spotify.com<br/>/authorize, /api/token"]
        API["api.spotify.com/v1"]
        DEV["Dispositivo<br/>Spotify Connect"]
    end

    UI -- "GET file statici" --> CF -- OAC --> S3SITE
    UI -- "window.open" --> AUTH
    AUTH -- "PKCE: authorize + token<br/>(nessun secret)" --> ACC
    AUTH -- "postMessage<br/>solo stessa origine" --> UI
    UI -- "refresh token" --> ACC
    UI -- "Bearer token" --> API
    API -. "comanda" .-> DEV
    UI <--> LS
    UI <--> IDB
    UI -- "GET/PUT /me/data<br/>Bearer token Spotify" --> LAMBDA
    LAMBDA -- "GET /v1/me → id" --> API
    LAMBDA -- "Get/PutObject<br/>chiave = id" --> S3DATA
```

### 4.2 Pagine

| File                               | Ruolo                                                                                                |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `index.html`                       | Unica pagina dell'app. Contiene la CSP, carica librerie e moduli in ordine e ha solo `<div class="main-container">`. |
| `auth/index.html` + `auth/auth.js` | Popup di login PKCE (§ 5.2), con una CSP più restrittiva.                                            |
| `auth/spotify-config.js`           | Client id Spotify (pubblico) e URL del token, condivisi da app e popup.                              |
| `site/the-main.html`               | Frammento HTML della schermata principale, caricato con `$.get`.                                     |
| `site/select-playlists.html`       | Frammento della finestra di scelta delle playlist.                                                   |
| `site/delete-track.html`           | Frammento di una vecchia finestra di cancellazione, non usato.                                       |
| `site/awstest.html`                | Prova del vecchio accesso AWS via Cognito; resta nel repository ma non viene pubblicato.             |

### 4.3 Moduli JavaScript

Script classici che espongono variabili globali, caricati da `index.html` in quest'ordine.

| Modulo                   | Globale esposto                                                             | Responsabilità                                                                                       |
| ------------------------ | --------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `libs/jquery-3.1.1.js`   | `$`                                                                         | jQuery.                                                                                              |
| `msg.js`                 | `msg(text, css)`                                                            | Messaggi temporanei in alto a destra, sempre come testo.                                             |
| `version.js`             | `CSPOT4_VERSION`                                                            | Versione mostrata all'avvio (`"29 sel playlists"`).                                                  |
| `common-utils.js`        | `clone`, `now`, `scramble`, `pwait`, `Math.seed`, `singleton`, `semplifica` | Utilità. `clone` è una copia profonda via jQuery; `scramble` mescola un array con un PRNG basato su `Math.sin`. |
| `auth/spotify-config.js` | `SPOTIFY_CLIENT_ID`, `SPOTIFY_TOKEN_URL`                                    | Configurazione OAuth.                                                                                |
| `spotlib.js`             | `spotlib`                                                                   | **Client della Spotify Web API** e gestione dei token. Le chiamate passano da `sendReq`, che aggiunge il Bearer e accende il LED. Circa metà delle funzioni esposte non è usata (§ 10.2). |
| `rot-label.js`           | `<rotating-label>`                                                          | Web component che mostra un testo e lo fa scorrere se è troppo lungo.                                |
| `popup/popup.js`         | `popup.alert`, `popup.confirm`                                              | Finestre di dialogo.                                                                                 |
| `db2.js`                 | `db2`                                                                       | IndexedDB: database `cspot4v2`, store `global`, chiave = id profilo Spotify.                         |
| `choose-playlist.js`     | `choosePlaylists(title, playlists)`                                         | Scelta multipla delle playlist; restituisce `{arr, ok}`.                                             |
| `delete-track.js`        | `deleteTrack(trid)`                                                         | Caricato ma non usato.                                                                               |
| `initialize-device.js`   | `initializeDevice()`                                                        | Scelta e attivazione del dispositivo (§ 2.2).                                                        |
| `the-main.js`            | `theMain`, `commands`, `me`                                                 | **Controller**: avvio, costruzione della pagina, comandi, rendering del brano e della barra.         |
| `no-sleep.js`            |                                                                             | Video silenzioso (data URI) per impedire lo spegnimento dello schermo.                               |
| `status-refresher.js`    | `spotStatusRefresher(cb)`                                                   | Polling dello stato del player ogni 5 s, senza sovrapposizioni.                                      |
| `cloud.js`               | `cloud.read`, `cloud.write`                                                 | Client della Lambda (§ 7).                                                                           |
| `asset.js`               | `asset`, `updateAssetFrom*`                                                 | **Store** dello stato, con eventi e persistenza (§ 4.4).                                             |

Non caricati: `my-sam-lib.js`, `libs/NoSleep.js`, `libs/jquery-1.11.2.js`, `libs/modernizr-*.js`.

### 4.4 Lo store `asset`

`asset` tiene un oggetto privato `data` e lo espone con getter e setter:

- i **getter** restituiscono una **copia** profonda, in cache finché il dato non cambia (`readOnlyCopy`);
- i **setter** copiano il valore e lanciano l'evento `db-data-changed`;
- `setStatus` lancia `play-status` e, se cambia il brano, `track-changed`.

| Evento            | Chi ascolta                | Effetto                                                                                    |
| ----------------- | -------------------------- | ------------------------------------------------------------------------------------------ |
| `db-data-changed` | `asset.js`                 | Se i dati sono cambiati dall'ultimo salvataggio, salva in IndexedDB e in cloud (dopo 5 s). |
| `play-status`     | `the-main.js` `onStatus`   | Aggiorna pulsanti play/pausa e barra.                                                      |
| `track-changed`   | `the-main.js` `updateSong` | Aggiorna titolo, artista, album, sfondo e playlist.                                        |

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
    B->>B: scelta dispositivo (se fallisce, si prosegue)
    B->>SP: PUT /v1/me/player (trasferimento, se serve)
    B->>IDB: get(idProfilo) → dati in cache
    B->>B: carica the-main.html e mostra il brano
    Note over B: dopo 1,5 s
    B->>L: GET /me/data (Bearer)
    B->>IDB: get(idProfilo)
    B->>B: unione cloud + IndexedDB
    B->>SP: GET /v1/me/playlists (max 50)
    loop per ogni playlist con snapshot_id cambiato
        B->>SP: GET /playlists/{id}/tracks (pagine da 100)
    end
    B->>B: abilita delete / add / random
    B-->>IDB: salvataggio (dopo 5 s)
    B-->>L: PUT /me/data (dopo 5 s)
```

### 5.2 Autenticazione (Authorization Code + PKCE)

1. `spotlib.getToken` restituisce il token in memoria se scade fra più di 60 s. Altrimenti avvia una richiesta, condivisa fra le chiamate concorrenti.
2. Se `localStorage.cspot4RefreshToken` esiste, chiama `POST accounts.spotify.com/api/token` con `grant_type=refresh_token` e `client_id`, senza secret. Se Spotify restituisce un nuovo refresh token, lo salva. Se il refresh è rifiutato (400/401), lo cancella e passa al login.
3. Altrimenti apre il popup `auth/index.html?__START__=1`, che genera `code_verifier` e `state` casuali, li tiene in `sessionStorage` e redirige a `/authorize` con `code_challenge_method=S256`.
4. Spotify torna su `auth/index.html?code=...&state=...`. Il popup controlla lo `state`, scambia il code con `client_id` e `code_verifier`, manda `{token, refresh_token, expires_in}` alla finestra principale con `postMessage(msg, location.origin)` e si chiude. In caso di errore manda `onTokenError` e mostra il motivo.
5. La finestra principale accetta solo messaggi con `event.origin` uguale al proprio e `event.source` uguale al popup, e salva in `localStorage` solo il refresh token.

Se il popup è bloccato dal browser o chiuso a metà, `getToken` fallisce con un errore invece di restare in attesa.

Il redirect URI dev'essere registrato nella dashboard Spotify: `https://spotify.andrenacci.com/auth/index.html` in produzione, `http://127.0.0.1:8080/auth/index.html` in locale (Spotify non accetta `localhost`).

### 5.3 Riproduzione casuale (random)

1. `choosePlaylists` mostra tutte le playlist; l'utente ne sceglie alcune.
2. `asset.setSelectedPlayLists(arr)`.
3. `getSelectedTracks` unisce i brani delle playlist scelte (dalla cache `playlistsTracks`), esclusi gli URI `spotify:local:`.
4. `scramble` mescola; si prendono 100 brani consecutivi a partire da un indice casuale.
5. `setScaletta(uris)`, `PUT /me/player/shuffle?state=false`, `PUT /me/player/play` con `{uris}`.

I duplicati (stesso brano in più playlist) non vengono tolti: un brano presente in più playlist ha più probabilità di uscire.

### 5.4 Unione dei dati cloud e locali

`updateAssetFromCloudAndDB` sceglie, per ogni chiave, il valore di IndexedDB se è più recente di quello in cloud, altrimenti quello in cloud; la blacklist è l'**unione** delle due. Il confronto però usa il campo `lastSaved`, mentre il salvataggio scrive `lastSave`: di fatto vince sempre il cloud quando ha la chiave (D-4).

## 6. Modello dei dati

### 6.1 IndexedDB (`cspot4v2` / `global`)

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

### 6.2 Cloud (`s3://spotify-user-data/<id profilo>`)

Uguale al precedente ma **senza `playlistsTracks`** e senza `id`. Oggi circa 32 KB, quasi tutto per gli oggetti playlist completi (immagini, owner, URL); basterebbero `id`, `name`, `owner.id`, `snapshot_id` e `appliData`.

### 6.3 `localStorage`

| Chiave               | Contenuto                                                                            |
| -------------------- | ------------------------------------------------------------------------------------ |
| `cspot4RefreshToken` | Refresh token Spotify. **Dato sensibile**: chi lo legge controlla l'account Spotify. |
| `currDeviceId`       | Ultimo dispositivo usato.                                                            |

### 6.4 `sessionStorage` (solo nel popup)

`cspot4_pkce`: `code_verifier` e `state` del login in corso; cancellato al ritorno da Spotify.

## 7. Backend: Lambda `store-s3`

Codice: `lambda/index.mjs`, un file senza dipendenze (runtime `nodejs24.x`, che include `@aws-sdk/client-s3`). Esposta con **Function URL** in eu-south-1 (indirizzo in `site/js/cloud.js`). La Function URL non ha autenticazione AWS (`AuthType NONE`): l'autenticazione la fa la Lambda con il token Spotify.

### 7.1 Contratto

| Metodo | Path       | Header                                         | Effetto                                     | Risposta                                |
| ------ | ---------- | ---------------------------------------------- | ------------------------------------------- | --------------------------------------- |
| `GET`  | `/me/data` | `Authorization: Bearer <access token Spotify>` | Legge `s3://spotify-user-data/<id Spotify>` | 200 con il JSON salvato; 404 se non c'è |
| `PUT`  | `/me/data` | idem, `Content-Type: application/json`         | Valida (oggetto JSON, max 1 MB) e salva     | 204                                     |
| altro  |            |                                                |                                             | 404 (path) o 405 (metodo)               |

Errori: 401 token mancante o non valido, 400 JSON non valido, 413 troppo grande, 502 Spotify non risponde, 500 errore interno. Le risposte non contengono dati di debug; nei log va solo il messaggio d'errore, mai header, token o body.

- **L'utente lo decide la Lambda**: chiama `GET https://api.spotify.com/v1/me` con il token ricevuto e usa l'`id` restituito come chiave. L'associazione hash(token) → id resta in memoria 5 minuti.
- **Bucket fisso**: variabile d'ambiente `BUCKET=spotify-user-data`.
- **CORS** (sulla Function URL, che gestisce anche il preflight): origini `https://spotify.andrenacci.com` e `http://127.0.0.1:8080`, metodi `GET` e `PUT`, header `authorization` e `content-type`.
- **Ruolo** `store-s3-role-47kf2ftq`: policy inline `lambda-store-s3` con `s3:GetObject`/`s3:PutObject` su `spotify-user-data/*` e `s3:ListBucket` sul bucket (serve a S3 per rispondere "non esiste" invece di "accesso negato"), più la policy standard per i log.
- **Limiti**: concorrenza riservata 5, timeout 10 s, memoria 128 MB.

### 7.2 Deploy

A mano, con il profilo `paolo-admin` (`paolo-operator` non ha i permessi Lambda): zip con il solo `index.mjs`, poi

```
aws lambda update-function-code --function-name store-s3 --zip-file fileb://store-s3.zip --region eu-south-1 --profile paolo-admin
```

## 8. Infrastruttura e deploy

### 8.1 Risorse AWS

| Risorsa                                     | Configurazione                                                                                       |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| CloudFront `E150W611M1TT5C`                 | Alias `spotify.andrenacci.com`, certificato ACM wildcard `*.andrenacci.com` (condiviso con altri siti: non va toccato), `DefaultRootObject` `index.html`, redirect da http a https, TLS 1.2 minimo. Origine: bucket del sito tramite **OAC** `E39SQ53UF6VTYV`. Response headers policy `cspot4-security-headers` (§ 9.1). |
| Bucket `spotify.andrenacci.com` (us-east-1) | **Privato**: Block Public Access attivo, nessun website hosting, la bucket policy permette `s3:GetObject` solo alla distribuzione CloudFront. Contiene solo `index.html`, `auth/` e `site/`. |
| Bucket `spotify-user-data` (eu-south-1)     | Privato, **versioning** attivo; le versioni vecchie e gli oggetti cancellati vengono eliminati dopo 30 giorni. Un oggetto per profilo Spotify. |
| Lambda `store-s3` (eu-south-1)              | § 7.                                                                                                 |

### 8.2 Deploy del sito

| Operazione    | Come                                                                                                 |
| ------------- | ---------------------------------------------------------------------------------------------------- |
| Pubblicazione | `aws-sync.bat` (profilo `paolo-operator`): copia `index.html` e sincronizza con `--delete` `auth/` e `site/`, esclusi `*.less`, `idee.txt`, `awstest.html`. |
| Invalidazione | `aws-refresh-cache.bat`: invalida `/*` su CloudFront.                                                |

### 8.3 Sviluppo locale

Non c'è un `package.json`. Serve un server statico dalla radice sulla porta 8080, per esempio `npx http-server -a 127.0.0.1 -p 8080 -c-1`, aperto su `http://127.0.0.1:8080/` (non `localhost`: è l'indirizzo registrato su Spotify e ammesso dal CORS della Lambda). Da locale l'app legge e scrive i dati cloud reali.

### 8.4 Profili AWS CLI

| Profilo          | Uso                                              |
| ---------------- | ------------------------------------------------ |
| `paolo-operator` | Deploy del sito (S3 + invalidazione CloudFront). |
| `paolo-admin`    | Lambda, IAM, configurazione di S3 e CloudFront.  |

### 8.5 Versionamento

Git, remote GitHub `zawinul/cspot4`. Branch di lavoro `multiuser`, principale `master`, più molti branch storici (`dev`, `prod`, `mobx`, `sam`, `vanilla`, `webcomponent`, ...).

## 9. Sicurezza

### 9.1 Misure in essere

| Area                | Misura                                                                                               |
| ------------------- | ---------------------------------------------------------------------------------------------------- |
| Credenziali Spotify | Login PKCE: nessun client secret nel client. `state` casuale verificato. Token passati dal popup solo alla stessa origine. In `localStorage` solo il refresh token. |
| Dati utente         | La Lambda ricava l'utente dal token Spotify: nessuno può leggere o scrivere i dati di un altro. Bucket fisso, ruolo minimo, CORS limitato, concorrenza massima 5, versioning sul bucket dati. |
| XSS                 | I dati esterni (nomi di brani, artisti, playlist) entrano nel DOM solo con `.text()`. Le altre chiamate a `.html()` caricano frammenti HTML dell'app stessa. |
| CSP (`<meta>`)      | `index.html`: script solo dal sito, da cdnjs e da jsdelivr; stili dal sito, da cdnjs e inline; font da cdnjs; immagini dal sito, `data:` e dai CDN di Spotify (`*.scdn.co`, `*.spotifycdn.com`); richieste solo verso il sito, `api.spotify.com`, `accounts.spotify.com` e la Lambda; `object-src 'none'`, `base-uri 'self'`, `form-action 'none'`. `auth/index.html`: `default-src 'none'`, script solo dal sito, richieste solo verso `accounts.spotify.com`. Nessuno script inline. |
| SRI                 | `integrity` SHA-384 su tutti gli script e i CSS da CDN.                                              |
| Header (CloudFront) | `Strict-Transport-Security: max-age=31536000`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` (camera, microfono, posizione, pagamenti negati). |
| Hosting             | Bucket privato letto solo da CloudFront; solo https; pubblicati solo i file dell'app.                |

### 9.2 Rischi residui

| #   | Rischio                                            | Note                                                                                                 |
| --- | -------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| R-1 | **Refresh token in `localStorage`**                | Leggibile da qualunque codice eseguito nella pagina. Mitigato da correzione XSS + CSP + SRI.         |
| R-2 | **Librerie vecchie**                               | jQuery 3.1.1 (XSS noti prima della 3.5, sfruttabili solo passando HTML non fidato a jQuery, cosa che il codice non fa più); moment 2.20.1 (ReDoS nel parsing di date, che l'app non fa su input esterni). |
| R-3 | **`style-src 'unsafe-inline'`**                    | Necessario per gli attributi `style` dei frammenti HTML. Non permette di eseguire script.            |
| R-4 | **CSP solo nel `<meta>`**                          | `frame-ancestors` non è disponibile nel `<meta>`; l'incorporamento in iframe è comunque bloccato da `X-Frame-Options: DENY`. |
| R-5 | **Scope OAuth più ampi del necessario**            | `user-library-*` e `user-top-read` non servono (§ 2.1).                                              |
| R-6 | **Codice di debug**                                | `debugger;` in `the-main.js:64,305` e `delete-track.js:21`; i log in console riportano URL e dati delle chiamate. |
| R-7 | **URL di redirect vecchi** nella dashboard Spotify | Indirizzi che non esistono più (vecchi bucket, CloudFront `d1r52…`, `http://` su domini pubblici): andrebbero tolti. |

## 10. Difetti noti e debito tecnico

### 10.1 Difetti

La numerazione segue quella della prima analisi (i difetti risolti sono in `STORIA.md`).

| #    | Dove                       | Problema                                                                                             | Effetto                                                                                              |
| ---- | -------------------------- | ---------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| D-1  | `popup/popup.js:13`        | `popup.alert(txt, timeout)` chiama `visibleTimeout`, che non esiste più.                             | Errore se si usa l'alert con timeout (oggi nessuno lo fa).                                           |
| D-2  | `asset.js:345,349`         | `updateAssetFromDB` assegna `asset.selectedPlayLists` e `asset.scaletta` come proprietà dell'oggetto, invece di usare i setter. | Selezione e scaletta da IndexedDB ignorate al primo caricamento (le recupera poi l'unione con il cloud). |
| D-3  | `the-main.js:259,277`      | Il comando album legge e scrive `asset.scaletta` invece di `getScaletta()`/`setScaletta()`.          | Il comando album parte sempre da una scaletta vuota: la posizione si perde e la scaletta non viene salvata. |
| D-4  | `asset.js:311-316`         | L'unione cloud/DB confronta `lastSaved`, ma il campo salvato è `lastSave`.                           | Vince sempre il cloud: modifiche locali non ancora salvate in cloud possono andare perse.            |
| D-5  | `the-main.js:108`          | Senza playlist, il testo viene impostato su `.playlist` invece che su `.playlist .testo`.            | Resta visibile l'elenco di playlist del brano precedente.                                            |
| D-6  | RF-40                      | La blacklist non è usata da `getSelectedTracks`.                                                     | I brani in blacklist continuano a uscire nel random.                                                 |
| D-7  | `spotlib.js:148,156`       | `/v1/me/playlists` con `limit=50` senza paginazione.                                                 | Le playlist oltre la cinquantesima non vengono viste e vengono tolte dai dati salvati.               |
| D-9  | `the-main.js:421`          | `status.device.name` letto prima di controllare che `device` esista.                                 | Eccezione nel listener di stato quando non c'è un dispositivo.                                       |
| D-12 | `choose-playlist.js:32,44` | La selezione precedente non viene proposta (`selectedPlaylists` letto ma non usato).                 | Bisogna riselezionare le playlist ogni volta.                                                        |

### 10.2 Debito tecnico

- **Variabili globali implicite**: `plid`, `tr`, `t` (`the-main.js`), `mempl`, `changed`, `clouddata` (`asset.js`), `objectStore` (`db2.js`). Un `"use strict"` le trasformerebbe in errori.
- **Codice morto in `spotlib.js`**: `patchReq`, `getPlaylistIds`, `getPlaylistById`/`getPlaylistByName` (non funzionano più: usano `spotlib.playlists.items`, che ora è un array), `getRecommendations`, `getFeaturedPlaylists`, `getGenres`, `getCategories`, `getTopArtists`/`getTopTracks`, `getQueue`, `addToQueue`, `getTrackById`/`getTracksById`, `setPlaylistTracks`. Alcuni di questi endpoint Spotify sono chiusi alle app nuove da fine 2024.
- **File non usati**: `delete-track.js`/`.html` (il primo è caricato), `my-sam-lib.js`, `libs/NoSleep.js`, `libs/jquery-1.11.2.js`, `libs/modernizr-*.js`, `awstest.html`, `popup.less`, `idee.txt`; `css/index.css` e `css/main.css` da verificare.
- **Endpoint Spotify vecchi**: `/v1/users/{id}/playlists/{pid}/tracks` (`spotlib.js:103,112,483`) andrebbe sostituito con `/v1/playlists/{pid}/tracks`; `escape()` (`spotlib.js:113,123`) con `encodeURIComponent()`.
- **Stili asincroni misti**: `$.Deferred`, `Promise` e `async/await` insieme; `sendReq` avvolge `$.ajax` a mano.
- **Dialoghi nativi** (`alert`, `confirm`, `prompt`) misti a `popup.*`: scomodi su mobile e bloccanti.
- **Nessun test, nessun linter, nessun `package.json`**.
- **`.gitignore`** copiato da un progetto Java: non c'entra con questo repository.
- **Infrastruttura non descritta come codice**: risorse AWS create e modificate a mano.

## 11. Glossario

| Termine                  | Significato                                                                                          |
| ------------------------ | ---------------------------------------------------------------------------------------------------- |
| **Scaletta**             | La sequenza di URI di brani generata dal comando random (ed eventualmente espansa dal comando album), inviata a Spotify come coda. |
| **Blacklist**            | Elenco di id di brani da non riproporre nel random (oggi non applicato).                             |
| **Asset**                | Lo store centrale dello stato applicativo (`asset.js`).                                              |
| **Snapshot id**          | Identificativo di versione di una playlist Spotify: cambia a ogni modifica dei brani.                |
| **Dispositivo / device** | Un player Spotify Connect comandato dall'app.                                                        |
| **PKCE**                 | *Proof Key for Code Exchange*: variante del flusso OAuth Authorization Code per client pubblici, senza client secret. |
| **OAC**                  | *Origin Access Control*: permette a CloudFront di leggere da un bucket S3 privato.                   |
| **Function URL**         | Endpoint HTTPS diretto di una Lambda, senza API Gateway.                                             |
| **CSP**                  | *Content-Security-Policy*: regola che dice al browser da dove la pagina può caricare risorse e verso quali server può fare richieste. |
| **SRI**                  | *Subresource Integrity*: hash che il browser controlla prima di eseguire un file preso da un CDN.    |