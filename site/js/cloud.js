// Client della Lambda store-s3 v2: salva e legge i dati dell'utente su S3.
// L'utente lo decide la Lambda a partire dal token Spotify (Authorization: Bearer),
// non il client: il parametro id di read/write resta solo per compatibilita' con i chiamanti.
cloud = (function(){
	const endpoint = 'https://ztodw5a5y6h7ykuermuznv3jtu0cadum.lambda-url.eu-south-1.on.aws/me/data';

	async function call(method, body) {
		const token = await spotlib.getToken();
		const opt = { method, headers: { Authorization: 'Bearer ' + token } };
		if (body !== undefined) {
			opt.headers['Content-Type'] = 'application/json';
			opt.body = JSON.stringify(body);
		}
		return fetch(endpoint, opt);
	}

	// Restituisce i dati salvati, oppure null se non ce ne sono o se il cloud non risponde
	// (in quel caso l'app va avanti con i dati locali di IndexedDB).
	async function read(id) {
		try {
			const res = await call('GET');
			if (res.status === 404)
				return null;
			if (!res.ok)
				throw new Error('HTTP ' + res.status);
			return await res.json();
		} catch (e) {
			console.warn('cloud.read fallita:', e);
			return null;
		}
	}

	async function write(id, data) {
		try {
			const res = await call('PUT', data);
			if (!res.ok)
				throw new Error('HTTP ' + res.status);
			return true;
		} catch (e) {
			console.warn('cloud.write fallita:', e);
			msg('salvataggio cloud non riuscito').css({ backgroundColor: 'yellow' });
			return false;
		}
	}

	return {
		read,
		write
	}
})();
