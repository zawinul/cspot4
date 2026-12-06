// Popup di login Spotify: Authorization Code + PKCE (nessun client secret nel client).
//
// Fase 1 (aperto da spotlib con ?__START__=1): genera code_verifier e state casuali,
//   li tiene in sessionStorage (resta nella scheda del popup) e va su accounts.spotify.com.
// Fase 2 (Spotify torna qui con ?code=...&state=...): verifica lo state, scambia il code
//   col token usando il verifier e passa il risultato alla finestra che ha aperto il popup,
//   solo se ha la nostra stessa origine.
//
// Richiede SPOTIFY_CLIENT_ID e SPOTIFY_TOKEN_URL da spotify-config.js.

const SCOPES = [
	"playlist-read-private", "playlist-read-collaborative",
	"playlist-modify-public", "playlist-modify-private",
	"user-library-read", "user-library-modify",
	"user-read-private", "user-top-read",
	"user-read-playback-state", "user-modify-playback-state"
].join(' ');

const PKCE_KEY = 'cspot4_pkce';

// avvio senza onload="..." nell'HTML: la CSP non permette script inline
window.addEventListener('load', init);

function init() {
	const job = new URLSearchParams(location.search).has('__START__') ? start() : receive();
	job.catch(fail);
}

// Deve coincidere con l'URL registrato nella dashboard dell'app Spotify.
function redirectUri() {
	return location.origin + location.pathname;
}

function base64url(bytes) {
	let s = '';
	bytes.forEach(b => s += String.fromCharCode(b));
	return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function randomString(nbytes) {
	const a = new Uint8Array(nbytes);
	crypto.getRandomValues(a);
	return base64url(a);
}

async function start() {
	const verifier = randomString(64);   // 86 caratteri (PKCE: da 43 a 128)
	const state = randomString(16);
	sessionStorage.setItem(PKCE_KEY, JSON.stringify({ verifier, state }));

	const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
	const params = new URLSearchParams({
		client_id: SPOTIFY_CLIENT_ID,
		response_type: 'code',
		redirect_uri: redirectUri(),
		scope: SCOPES,
		state,
		code_challenge_method: 'S256',
		code_challenge: base64url(new Uint8Array(digest))
	});
	location.href = 'https://accounts.spotify.com/authorize?' + params;
}

async function receive() {
	const q = new URLSearchParams(location.search);
	const saved = JSON.parse(sessionStorage.getItem(PKCE_KEY) || 'null');
	sessionStorage.removeItem(PKCE_KEY);
	// toglie code e state dalla barra degli indirizzi e dalla cronologia
	history.replaceState(null, '', location.pathname);

	if (q.get('error'))
		throw new Error('Spotify ha rifiutato il login: ' + q.get('error'));
	if (!saved || !q.get('state') || q.get('state') !== saved.state)
		throw new Error('state non valido: login non avviato da questa app');

	const res = await fetch(SPOTIFY_TOKEN_URL, {
		method: 'POST',
		headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
		body: new URLSearchParams({
			grant_type: 'authorization_code',
			code: q.get('code'),
			redirect_uri: redirectUri(),
			client_id: SPOTIFY_CLIENT_ID,
			code_verifier: saved.verifier
		})
	});
	const t = await res.json();
	if (!res.ok || !t.access_token)
		throw new Error('scambio del code fallito: ' + (t.error_description || t.error || res.status));

	send({ cmd: 'onToken', token: t.access_token, refresh_token: t.refresh_token, expires_in: t.expires_in });
	window.close();
}

function send(msg) {
	if (window.opener)
		window.opener.postMessage(msg, location.origin);
}

function fail(e) {
	const text = (e && e.message) || String(e);
	console.error(e);
	send({ cmd: 'onTokenError', error: text });
	document.body.textContent = 'Login non riuscito: ' + text;
}
