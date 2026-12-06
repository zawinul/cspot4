var spotlib = {
	profile: null,
	playlists: null,
	playlist: {},
	initialized: $.Deferred()
};


(function () {

	var led = $('<div class="led"/>');

	var ledcnt = 0;

	setTimeout(function () { led.appendTo('body'); }, 2000, 'led append');

	function ledOn() {
		if (++ledcnt == 1)
			led.stop(true, true).fadeIn(5);
		//console.log('led '+ledcnt);
	}
	function ledOff() {
		if (--ledcnt == 0)
			led.stop(true, true).fadeOut(100);
		//console.log('led '+ledcnt);
	}

	async function sendReq(req) {
		// if (!req.myNoLog)
		// 	console.log({sendReq:req});
		let token = await getToken();
		let p = new Promise(function(resolve, reject){
			ledOn();
			if (!req.myNoLog)
				if (req.url != 'https://api.spotify.com/v1/me/player')
					console.log('calling ' + req.method + ' ' + req.url + ' ' + (req.data || ""));
			if (!req.headers)
				req.headers = {};
			req.headers.Authorization = 'Bearer ' + token;
			req.dataType = req.dataType || 'json';


			req.jsonp = false;
			req.cache = false;
			req.error = function (jqXHR, textStatus, errorThrown) {
				console.log("%cFAIL " + req.method + " " + req.url, "background-color:red;color:white");
				console.log({ reqError: arguments });
				ledOff();
				//console.log({sendReqFail:{req:req, args:arguments, t:this}});
				msg("Err: " + req.method + " " + req.url).css({ backgroundColor: 'yellow' });
				msg(jqXHR.status + ' ' + jqXHR.statusText).css({ backgroundColor: 'yellow' });
				reject({jqXHR, textStatus, errorThrown});
			}
			req.success = function(data) {
				try {
					//console.log({arrived:data});
					ledOff();
					resolve(data);
				}catch(e) {
					console.log(e);
				}
			}
			//console.log({before:req})
			//patchReq(req);
			//console.log({afer:req})
			$.ajax(req);
		});
		let data = await p;
		if (!req.myNoLog)
			console.log({pdata:data})
		return data;
	}

	function callSpotify(url, data, opts) {
		var opt = {
			method: 'get',
			dataType: 'json',
			url: url,
			jsonp: false,
			cache: false
		};
		if (data)
			opt.data = data;
		if (opts)
			$.extend(opt, opts);

		return sendReq(opt);
	}




	function patchReq(req) {
		let u = req.url;
		req.headers['Target-Endpoint'] = u;
		req.url = 'http://127.0.0.1:3000';
	}




	function deleteFromPlaylist(playlistId, songUri) {
		var url = "https://api.spotify.com/v1/users/" + spotlib.profile.id + "/playlists/" + playlistId + "/tracks";
		var opts = {
			method: 'delete'
		};
		var data = JSON.stringify({ tracks: [{ uri: songUri }] });
		return callSpotify(url, data, opts);
	}

	function addToPlaylist(playlistId, songUri) {
		var url = "https://api.spotify.com/v1/users/" + spotlib.profile.id + "/playlists/" + playlistId + "/tracks";
		url += "?uris=" + escape(songUri);
		var opts = {
			method: 'post'
		};
		return callSpotify(url, null, opts);
	}


	function addToQueue(songUri) {
		var url = "https://api.spotify.com/v1/me/player/queue";
		url += "?uri=" + escape(songUri);
		var opts = {
			method: 'post'
		};
		return callSpotify(url, null, opts);
	}

	function getQueue() {
		var url = "https://api.spotify.com/v1/me/player/queue";
		var opts = {
			method: 'get'
		};
		return callSpotify(url, null, opts);
	}

	function getProfile() {
		console.log('getProfile');
		return callSpotify("https://api.spotify.com/v1/me").then(function (x) {
			spotlib.profile = x;
			return x;
		});
	}

	async function getPlaylists() {
		console.log('getPlaylists');
		let pl = await callSpotify("https://api.spotify.com/v1/me/playlists", { limit: 50 });
		spotlib.playlists = pl.items.filter(x=>!!x);

		return spotlib.playlists;
	}

	function getPlaylistIds() {
		console.log('getPlaylistIds');
		return callSpotify("https://api.spotify.com/v1/me/playlists", { limit: 50 }).then(function (x) {
			spotlib.playlists = x;
		}).then(x => {
			return x.items.map(y => y.id);
		});
	}

	function getFeaturedPlaylists() {
		var opt = {
			limit: 50,
			//timestamp:'2015-12-28T12:05:00',
			country: 'IT'
		};
		var u = 'https://api.spotify.com/v1/browse/featured-playlists';
		var d = callSpotify(u, opt);
		d.then(function (x) {
			spotlib.featuredPlaylists = x.playlists;
		});
		return d;
	}

	function getGenres() {
		var opt = {
			limit: 100
		};
		var u = 'https://api.spotify.com/v1/recommendations/available-genre-seeds';
		var d = callSpotify(u, opt);
		d.then(function (x) {
			spotlib.genres = x.genres;
		});
		return d;

	}


	function getRecommendations() {
		var opt = {
			limit: 100
		};
		var u = 'https://api.spotify.com/v1/recommendations/recommendations';
		var d = callSpotify(u, opt);
		d.then(function (x) {
			spotlib.recommendations = x.genres;
		});
		return d;

	}

	function getTopArtists() {

		var u = 'https://api.spotify.com/v1/me/top/artists?limit=100';
		var d = callSpotify(u);
		d.then(function (x) {
			spotlib.topArtists = x.items;
		});
		return d;
	}

	function getTopTracks() {

		var u = 'https://api.spotify.com/v1/me/top/tracks?limit=100';
		var d = callSpotify(u);
		d.then(function (x) {
			spotlib.topTracks = x.items;
		});
		return d;
	}


	function setShuffle(s) {
		var u = 'https://api.spotify.com/v1/me/player/shuffle'
		if (typeof (s) != 'undefined')
			u += '?state=' + (!!arguments[0]);
		return callSpotify(u, null, { method: 'put', dataType:'text' });
	}

	function getCategories() {
		var opt = {
			limit: 50,
			country: 'IT',
			locale: 'it_IT'
		};
		var u = 'https://api.spotify.com/v1/browse/categories';
		var d = callSpotify(u, opt);
		d.then(function (x) {
			spotlib.categories = x.categories;
		});
		return d;
	}


	// async function getStatus() {
	// 	var req = {
	// 		method: 'GET',
	// 		dataType: 'text',
	// 		url: "https://api.spotify.com/v1/me/player"
	// 	};
	// 	//var ret = $.Deferred();
	// 	return callSpotify(null, null, req).then(x => {
	// 		if (!x || x.trim() == '')
	// 			spotlib.status = null;
	// 		else
	// 			spotlib.status = JSON.parse(x);
	// 		//ret.resolve(spotlib.status)
	// 		return spotlib.status;
	// 	});
	// 	//return ret;
	// }

	
	async function getStatus() {
		try {
			let x = await sendReq({
				method: 'GET',
				dataType: 'text',
				url: "https://api.spotify.com/v1/me/player",
				myNoLog:true
			});
			if (x && x.trim()!='')  {
				spotlib.status = JSON.parse(x);
				return spotlib.status;	
			}
		} catch(e) { 
			console.log(e);
		}
	}



	function getDevices() {
		var req = {
			method: 'GET',
			url: "https://api.spotify.com/v1/me/player/devices"
		};
		return sendReq(req).then(resp => {
			if (resp.device)
				return [resp.device];
			else
				return resp.devices;
		});
	}



	function getPlayers() {
		var req = {
			method: 'GET',
			url: 'https://api.spotify.com/v1/me/player/devices'
		}
		var ret = sendReq(req);
		ret.then(x => console.log({ getPlayers: x }));
		return ret;
	}

	function getDeviceId() {
		if (!getDeviceId.v) {
			getDeviceId.v = new $.Deferred();
			getPlayers().then(x => {
				console.log({ getDeviceId: x });
				var id = x.devices[0].id;
				getDeviceId.v.resolve(id);
			});
		}
		return getDeviceId.v;
	}

	function playNext() {
		var opt = {
			url: "https://api.spotify.com/v1/me/player/next",
			method: 'POST',
			dataType: 'text'

		};
		return spotlib.sendReq(opt);
	}

	function playPrevious() {
		var opt = {
			url: "https://api.spotify.com/v1/me/player/previous",
			method: 'POST',
			dataType: 'text'
		};
		return spotlib.sendReq(opt);
	}

	function playUri(uri, device_id, position_ms) {
		console.log({ playUri: { uri: uri, device_id: device_id } });

		if (!$.isArray(uri))
			return playUri([uri], device_id, position_ms);
		var data = { uris: uri };
		if (position_ms)
			data.position_ms = position_ms;

		var opt = {
			url: (device_id)
				? 'https://api.spotify.com/v1/me/player/play?device_id=' + device_id
				: 'https://api.spotify.com/v1/me/player/play',
			method: 'PUT',
			data: JSON.stringify(data)
		};
		return spotlib.sendReq(opt);
	}

	async function getPlaylistTracks(plist) {
		console.log('getPlaylistTracks ' + plist.name);
		var limit = 100;
		var offsetbase = 0;
		var offset = offsetbase;
		var ret = [];
		var total = '?';

		return new Promise(function (resolve, reject) {
			function f() {
				console.log('get ' + plist.name+' offset=' + offset + ' (total=' + total + ')');
				var u = plist.href;
				u += "/tracks?offset=" + offset + "&limit=" + limit;
				callSpotify(u).then(onData);
			}

			function onData(x) {
				total = x.total;
				for (var tr of x.items)
					ret.push(tr);
				offset = ret.length;
				if (offset < x.total)
					f();
				else
					resolve(ret);
			}
			f();
		});
	}


	
	function getAlbum(id) {
		var req = {
			method: 'GET',
			url: 'https://api.spotify.com/v1/albums/' + id
		}
		return sendReq(req);
	}

	function getPlaylistById(id, full) {
		console.log('getPlaylistById ' + id);
		var found = null;
		for (var i = 0; i < spotlib.playlists.items.length; i++) {
			if (spotlib.playlists.items[i].id == id)
				found = spotlib.playlists.items[i];
		}
		var ret = $.Deferred();
		var u = found.href;
		callSpotify(u).then(function (x) {
			spotlib.playlist[id] = x;
			if (full)
				getPlaylistTracks(x).then(function () { ret.resolve(x); })
			else
				ret.resolve(x);
		});
		return ret;
	}

	function getPlaylistByName(name, full) {
		console.log('getPlaylistByName ' + name);
		for (var i = 0; i < spotlib.playlists.items.length; i++) {
			if (spotlib.playlists.items[i].name == name)
				return getPlaylistById(spotlib.playlists.items[i].id, full);
		}
		return null;
	}

	function getTrackById(id) {
		var req = {
			method: 'GET',
			url: 'https://api.spotify.com/v1/tracks/' + id
		};

		return sendReq(req);
	}

	// function getTrackById(id) {
	// 	var ret = $.Deferred();
	// 	console.log('get from db '+id);
	// 	if (!id)
	// 		debugger;
	// 	db.getTrack(id).then(tr=> {
	// 		if (tr!=null) {
	// 			ret.resolve(tr);
	// 			return;
	// 		}
	// 		var req = {
	// 			method: 'GET',
	// 			url:'https://api.spotify.com/v1/tracks/'+id
	// 		};
	// 		sendReq(req).then(tr=>{
	// 			ret.resolve(tr);
	// 			console.log("ottenuta traccia "+id);
	// 		});
	// 	});
	// 	return ret;
	// }

	function getTracksById(ids) {
		var req = {
			method: 'GET',
			url: 'https://api.spotify.com/v1/tracks/?ids=' + ids.join(',')
		}
		return sendReq(req);
	}

	function setPlaylistTracks(pl, arr) {
		console.log({ a: 'setPlaylistTracks', pl: pl, arr: arr });
		var offset = 0;
		var ret = $.Deferred();
		function f() {
			console.log('setPlaylistTracks f: offset=' + offset);
			if (offset >= arr.length) {
				ret.resolve();
				return;
			}
			var arr1 = [];
			var m = (offset == 0) ? 'put' : 'post';
			for (var i = 0; i < 50; i++, offset++)
				if (offset < arr.length)
					arr1.push(arr[offset]);
			console.log('setPlaylistTracks f: len=' + arr1.length);
			var u = "https://api.spotify.com/v1/users/" + spotlib.profile.id + "/playlists/" + pl.id + "/tracks";
			console.log('url=' + u);
			var j = JSON.stringify({ uris: arr1 });
			var d = callSpotify(u, j, { method: m, contentType: 'application/json' });
			d.then(f);
		}
		f();
		return ret;
	}


	async function init() {
		let p = new Promise(async function(resolve, reject){
			await getProfile();
			spotlib.initialized.resolve();
			resolve();
		});
		return p;
	}

	// function sample() {
	// 	var da = getPlaylistByName('temp', true);
	// 	var db = getPlaylistByName('temp2', false);
	// 	$.when(da, db).then(onData);

	// 	function onData(a, b) {
	// 		console.log({ a: a, b: b });
	// 		var arr = [];
	// 		for (var i = 0; i < a.tracks.items.length; i++)
	// 			arr.push(a.tracks.items[i].track.uri);
	// 		console.log({ arr: arr });

	// 		for (var i = 0; i < 3000; i++) { //scramble
	// 			var i1 = Math.floor(Math.random() * arr.length);
	// 			var i2 = Math.floor(Math.random() * arr.length);
	// 			var t1 = arr[i1];
	// 			var t2 = arr[i2];
	// 			arr[i1] = t2;
	// 			arr[i2] = t1;
	// 		}
	// 		console.log('sorted');
	// 		setPlaylistTracks(b, arr);
	// 	}
	// }

	// Token di accesso Spotify (Authorization Code + PKCE, nessun client secret).
	// Ordine: token in memoria ancora valido -> refresh token in localStorage -> popup di login.
	// Le chiamate concorrenti condividono la stessa richiesta (un solo popup).
	async function getToken() {
		if (getToken.token && getToken.expire && (now() + 60000 < getToken.expire))
			return getToken.token;
		if (!getToken.pending)
			getToken.pending = obtainToken().finally(() => { getToken.pending = null; });
		return getToken.pending;
	}

	async function obtainToken() {
		let z = await refreshToken();
		if (!z)
			z = await loginPopup();
		getToken.token = z.token;
		getToken.expire = z.expire;
		return z.token;
	}

	function saveRefreshToken(rt) {
		if (rt)
			localStorage.cspot4RefreshToken = rt;
		// chiavi del vecchio flusso: l'access token non va tenuto in localStorage
		delete localStorage.cspot4Token;
		delete localStorage.cspot4TokenExpire;
	}

	function loginPopup() {
		return new Promise(function (resolve, reject) {
			const popup = window.open('auth/index.html?__START__=1');
			if (!popup) {
				reject(new Error('popup di login bloccato dal browser'));
				return;
			}
			let done = false;
			function finish() {
				done = true;
				window.removeEventListener('message', onMessage);
				clearInterval(watch);
			}
			function onMessage(event) {
				// accetta solo messaggi del nostro popup, dalla nostra origine
				if (event.origin !== location.origin || event.source !== popup)
					return;
				const msg = event.data || {};
				if (msg.cmd === 'onToken' && msg.token) {
					finish();
					saveRefreshToken(msg.refresh_token);
					resolve({ token: msg.token, expire: now() + (msg.expires_in || 3600) * 1000 });
				}
				else if (msg.cmd === 'onTokenError') {
					finish();
					reject(new Error(msg.error || 'login non riuscito'));
				}
			}
			// se l'utente chiude il popup senza completare il login
			const watch = setInterval(function () {
				if (popup.closed)
					setTimeout(function () {
						if (!done) {
							finish();
							reject(new Error('login annullato'));
						}
					}, 1000);
			}, 1000);
			window.addEventListener('message', onMessage);
		});
	}

	// Rinnova l'access token. Con PKCE Spotify puo' restituire un nuovo refresh token
	// (quello vecchio smette di valere): va salvato.
	// Se Spotify rifiuta il refresh token (revocato o scaduto) lo si cancella e si rifa' il login.
	async function refreshToken() {
		const rt = localStorage.cspot4RefreshToken;
		if (!rt)
			return null;
		const res = await fetch(SPOTIFY_TOKEN_URL, {
			method: "POST",
			headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
			body: new URLSearchParams({
				grant_type: 'refresh_token',
				refresh_token: rt,
				client_id: SPOTIFY_CLIENT_ID
			})
		});
		const jdata = await res.json().catch(() => ({}));
		if (!res.ok || !jdata.access_token) {
			console.warn('refresh token non accettato:', jdata.error || res.status);
			if (res.status === 400 || res.status === 401)
				delete localStorage.cspot4RefreshToken;
			return null;
		}
		saveRefreshToken(jdata.refresh_token);
		return {
			token: jdata.access_token,
			expire: now() + jdata.expires_in * 1000
		};
	}


	function pause() {
		var opt = {
			url: 'https://api.spotify.com/v1/me/player/pause',
			method: 'put',
			dataType: 'text'
		};

		return sendReq(opt).then(x => {
			console.log('paused');
		});
	}

	function resume() {
		var opt = {
			url: 'https://api.spotify.com/v1/me/player/play',
			method: 'put',
			dataType: 'text'
		};
		return sendReq(opt).then(x => {
			console.log('resumed');
		});
	}

	function seek(ms) {
		var opt = {
			url: 'https://api.spotify.com/v1/me/player/seek?position_ms=' + Math.floor(ms),
			method: 'put',
			dataType: 'text'
		};
		return sendReq(opt).then(x => {
			console.log('seeked to ' + ms);
		});

	}

	$.extend(spotlib, {
		init,
		sendReq,
		callSpotify,

		getProfile,
		deleteFromPlaylist,
		addToPlaylist,
		addToQueue,
		getQueue,
		getPlaylists,
		getPlaylistIds,
		getFeaturedPlaylists,
		getCategories,
		getPlaylistTracks,
		getPlaylistById,
		getPlaylistByName,
		setPlaylistTracks,
		getGenres,
		getTopArtists,
		getTopTracks,
		getStatus,
		getDevices,
		getToken,
		refreshToken,
		getPlayers,
		getDeviceId,
		getAlbum,
		getTrackById,
		getTracksById,
		playUri,
		playNext,
		playPrevious,
		pause,
		resume,
		seek,
		setShuffle
	});






})();

