// Lambda store-s3 v2: salva e legge i dati di CSPOT4 dell'utente Spotify che fa la richiesta.
//
//   GET /me/data   Authorization: Bearer <access token Spotify>  -> 200 JSON salvato | 404
//   PUT /me/data   idem, body JSON (max MAX_BYTES)                -> 204
//
// L'utente NON lo sceglie il client: la Lambda chiede a Spotify (GET /v1/me) a chi appartiene
// il token e usa il suo id come chiave dell'oggetto S3. Bucket fisso (variabile BUCKET).
// CORS e preflight OPTIONS li gestisce la configurazione della Function URL.
// Runtime Node.js 24: @aws-sdk/client-s3 (v3) e' gia' incluso, non servono dipendenze.

import { S3Client, GetObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { createHash } from 'node:crypto';

const BUCKET = process.env.BUCKET;
const MAX_BYTES = 1024 * 1024;
const ID_CACHE_MS = 5 * 60 * 1000;
const s3 = new S3Client({});

// hash(token) -> { id, exp }: evita una chiamata a Spotify a ogni richiesta
const idCache = new Map();

function reply(statusCode, body) {
	const r = { statusCode, headers: { 'Cache-Control': 'no-store' } };
	if (body !== undefined) {
		r.headers['Content-Type'] = 'application/json';
		r.body = typeof body === 'string' ? body : JSON.stringify(body);
	}
	return r;
}

class HttpError extends Error {
	constructor(status, message) { super(message); this.status = status; }
}

async function spotifyUserId(authHeader) {
	const m = /^Bearer\s+(\S+)$/i.exec(authHeader || '');
	if (!m)
		throw new HttpError(401, 'token mancante');
	const key = createHash('sha256').update(m[1]).digest('hex');
	const now = Date.now();
	const hit = idCache.get(key);
	if (hit && hit.exp > now)
		return hit.id;

	const res = await fetch('https://api.spotify.com/v1/me', {
		headers: { Authorization: 'Bearer ' + m[1] },
		signal: AbortSignal.timeout(4000)
	});
	if (res.status === 401)
		throw new HttpError(401, 'token non valido');
	if (!res.ok)
		throw new HttpError(502, 'Spotify non risponde (' + res.status + ')');
	const me = await res.json();
	if (!me.id || !/^[A-Za-z0-9._-]{1,128}$/.test(me.id))
		throw new HttpError(502, 'id utente Spotify inatteso');

	if (idCache.size > 500)
		idCache.clear();
	idCache.set(key, { id: me.id, exp: now + ID_CACHE_MS });
	return me.id;
}

async function readData(id) {
	try {
		const out = await s3.send(new GetObjectCommand({ Bucket: BUCKET, Key: id }));
		return reply(200, await out.Body.transformToString('utf-8'));
	} catch (e) {
		if (e.name === 'NoSuchKey')
			return reply(404, { error: 'nessun dato salvato' });
		throw e;
	}
}

async function writeData(id, event) {
	const raw = event.isBase64Encoded
		? Buffer.from(event.body || '', 'base64').toString('utf-8')
		: (event.body || '');
	if (Buffer.byteLength(raw, 'utf-8') > MAX_BYTES)
		throw new HttpError(413, 'dati troppo grandi');
	let data;
	try {
		data = JSON.parse(raw);
	} catch {
		throw new HttpError(400, 'JSON non valido');
	}
	if (!data || typeof data !== 'object' || Array.isArray(data))
		throw new HttpError(400, 'atteso un oggetto JSON');
	await s3.send(new PutObjectCommand({
		Bucket: BUCKET,
		Key: id,
		Body: raw,
		ContentType: 'application/json'
	}));
	return reply(204);
}

export async function handler(event) {
	try {
		if (!BUCKET)
			throw new Error('variabile BUCKET non impostata');
		const http = event.requestContext && event.requestContext.http || {};
		if (http.path !== '/me/data')
			return reply(404, { error: 'risorsa inesistente' });
		if (http.method !== 'GET' && http.method !== 'PUT')
			return reply(405, { error: 'metodo non ammesso' });

		const headers = event.headers || {};
		const id = await spotifyUserId(headers.authorization || headers.Authorization);
		return http.method === 'GET' ? await readData(id) : await writeData(id, event);
	} catch (e) {
		if (e instanceof HttpError)
			return reply(e.status, { error: e.message });
		// nei log solo il messaggio: mai header, token o body
		console.error('errore interno:', e.name, e.message);
		return reply(500, { error: 'errore interno' });
	}
}
