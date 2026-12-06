
var asset = (function(){
	
	var data = {
		playlists:[],
		playlistsTracks:{},
		selectedPlayLists:[],
		blacklist: [],
		spotlibProfile: {},
		updatedFromSpotify: false,
		status: {},
		curTrack: null,
		scaletta:null,
	}

	var readOnlyCache = {
	};

	function readOnlyCopy(key) {
		if (!readOnlyCache[key])
			readOnlyCache[key] = clone(data[key]);
		return readOnlyCache[key];
	}

	window.assetData = data;

	var eventListener = {};
	
	function trigger(event , ...args) {
		// console.log({trigger: {event, args}});
		if (eventListener[event]) {
			for(var fun of eventListener[event]) {
				fun.apply(asset, args);
			}
		}
	}

	var spotStatus = spotStatusRefresher(function(data) {
		asset.setStatus(data);
	});

	spotStatus.refresh();

	return {
		getPlaylists: function() {
			return readOnlyCopy('playlists');
		},
		setPlaylists(p) {
			let j = JSON.stringify(p);
			data.playlists = JSON.parse(j);
			delete readOnlyCache.playlists;
			trigger('db-data-changed');
		},
		getPlaylistsTracks: function() {
			return readOnlyCopy('playlistsTracks');
		},
		setPlaylistsTracks: function(p) {
			data.playlistsTracks = clone(p);
			delete readOnlyCache.playlistsTracks;
			trigger('db-data-changed');
		},
		setPlaylistsTrack: function(plId, p) {
			data.playlistsTracks[plId] = clone(p);
			delete readOnlyCache.playlistsTracks;
			trigger('db-data-changed');
		},
		setBlacklist: function(v) {
			data.blacklist = clone(v);
			delete readOnlyCache.blacklist;
			trigger('db-data-changed');
		},
		getBlacklist: function() {
			return readOnlyCopy('blacklist');
		},
		getSelectedPlayLists: function() {
			return readOnlyCopy('selectedPlayLists');
		},
		setSelectedPlayLists: function(v) {
			data.selectedPlayLists = clone(v);
			delete readOnlyCache.selectedPlayLists;
			trigger('db-data-changed');
		},
		getStatus: function()  {
			return readOnlyCopy('status');
		},
		setStatus: function(s) {
			if (!s)
				return;

			var oldItemId = (data.status && data.status.item) ? data.status.item.id : null;
			data.status = s;
			data.curItem = s.item;
			delete readOnlyCache.status;
			delete readOnlyCache.curItem;

			trigger('play-status', s, oldItemId);
			if (s.item && s.item.id &&  (oldItemId!=s.item.id)) {
				trigger('track-changed');	
			}		
			
		},
		getCurItem: function() {
			return readOnlyCopy('curItem');
		},
		get_debug_data: function() {
			return data;
		},
		on: function(event, listener) {
			if(!eventListener[event])
				eventListener[event] = [];
			eventListener[event].push(listener);
		},
		refreshStatus: function(delay) {
			return spotStatus.refresh(delay);
		},
		// getTrack:async function(id) {
		// 	if (!representation.tracks[id])
		// 		representation.tracks[id] = await spotlib.getTrackById(id);
		// 	return representation.tracks[id];
		// },
		setScaletta: function(v) {
			data.scaletta = clone(v);
			delete readOnlyCache.scaletta;
			trigger('db-data-changed');
		},
		getScaletta: function() {
			return readOnlyCopy('scaletta');
		},

	}
})();



function sendToDB(data) {
	sendToDB.data = data;
	function send() {
		//msg('update DB');
		db2.set(spotlib.profile.id, sendToDB.data);
	}
	if (!sendToDB.debouncedSend)
		sendToDB.debouncedSend = _.debounce(send, 5000);

	sendToDB.debouncedSend();
}

function sendToCloud(data) {
	sendToCloud.data = data;
	function send() {
		msg('update Cloud');
		cloud.write(spotlib.profile.id, sendToCloud.data);
	}
	if (!sendToCloud.debouncedSend)
		sendToCloud.debouncedSend = _.debounce(send, 5000);

	sendToCloud.debouncedSend();
}




var lastdbdata = {}, lastclouddata = {};

asset.on('db-data-changed', function(value) {
	let lastSave = new Date().getTime();
	//debugger;
	let pl = clone(asset.getPlaylists());
	let pt = asset.getPlaylistsTracks();
	let spl =  clone(asset.getSelectedPlayLists());
	let blacklist = asset.getBlacklist();
	let scaletta = clone(asset.getScaletta()); 

	let dbdata = {
		playlists: pl,
		playlistsTracks: pt,
		selectedPlayLists: spl,
		blacklist,
		scaletta 
	};
	if (!_.isEqual(dbdata, lastdbdata)) {
		lastdbdata = clone(dbdata);
		dbdata.lastSave = lastSave;
		sendToDB(dbdata);
	}

	clouddata = {
		playlists: pl,
		selectedPlayLists: spl,
		blacklist,
		scaletta
	};
	if (!_.isEqual(clouddata, lastclouddata)) {
		lastclouddata = clone(clouddata);
		clouddata.lastSave = lastSave;
		sendToCloud(clouddata);
	}
});


async function updateAssetFromSpotify() {
	var spotifyPlayLists = await spotlib.getPlaylists();
	let playlists = asset.getPlaylists() || [];
	let tracks = asset.getPlaylistsTracks() || {};
	let idmap = {};

	async function update(sList) {
		let id = sList.id;
		idmap[id] = true;
		let oldsnapId = 0;
		let plIndex = playlists.findIndex(x=>x.id==id);
		if (plIndex<0) {
			mempl = {id, snapshot_id:0, appliData:{}};
			playlists.push(sList);
			plIndex = playlists.length-1;
		}
		else
			mempl = playlists[plIndex];

		oldsnapId = mempl.snapshot_id;

		if (tracks[id] && (tracks[id].snapshot_id==sList.snapshot_id) && (oldsnapId==sList.snapshot_id)) {
			console.log('playlist '+sList.name+' is up to date');
			return;
		}
		msg('update '+sList.name);
		let ad = mempl.appliData || {};
		playlists[plIndex] = clone(sList);
		playlists[plIndex].appliData = ad;

		var arr = await spotlib.getPlaylistTracks(sList);
		arr = arr.filter(x=> x && x.track);
		arr = arr.map(x=>x.track).map(x=>({
			id: x.id,
			name:x.name,
			uri:x.uri,
			artist:x.artists.map(a=>a.name).join(','),
			album:x.album.name
		}));

		tracks[id] = { tracks:arr, snapshot_id:sList.snapshot_id };
		changed = true;
	}

	for (var sList of spotifyPlayLists) 
		await update(sList);

	// remove old playlists
	playlists = playlists.filter(function(x)  { 
		let id = x.id; 
		return !!idmap[x.id];
	});

	// for(var id in playlists) {
	// 	if (!idmap[id]) {
	// 		console.log('playlist '+playlists[id].name+' is not present anymore');
	// 		delete playlists[id];
	// 		delete tracks[id];
	// 		changed = true;
	// 	}
	// }


	// update from spotify maintaining custom data
	// for(pl of spotifyPlayLists) {
	// 	let id = pl.id;
	// 	let index = playlists.findIndex(x=>x.id==pl.id);
	// 	if (index<0) {
	// 		pl.appliData = pl.appliData || {};
	// 		playlists.push(pl);
	// 	}
	// 	else {
	// 		let appliData = playlists[index].appliData || {};
	// 		playlists[index] = clone(pl);
	// 		playlists[index].appliData = appliData;
	// 	}
	// }

	asset.setPlaylists(playlists); 
	asset.setPlaylistsTracks(tracks);

	//msg("spotify synchronized");

}


// async function updateAssetFromCloud(id) {
// 	var d = await cloud.read(id);
// 	debugger;
// 	if (d && d.playlists) 
// 		asset.setPlaylists(d.playlists);
// 	// if (d && d.playlistsTracks) 
// 	// 	asset.setPlaylistsTracks(d.playlistsTracks);
// 	if (d && d.selectedPlayLists) 
// 		asset.setSelectedPlayLists(d.selectedPlayLists);
// 	if (d && d.blacklist) 
// 		asset.setBlacklist(d.blacklist);
// 	if (d && d.scaletta) 
// 		asset.setScaletta(d.scaletta);
// }

window.inspectCloud = async function inspectCloud(id) {
	let t0 = new Date().getTime();
	var cl = await cloud.read(me.id);
	let t1 = new Date().getTime();
	console.log({inspectCloud:cl, time : t1-t0});
}

async function updateAssetFromCloudAndDB(profileId) {
	var cl = await cloud.read(profileId);
	var db = await db2.get(spotlib.profile.id);
	cl = cl || { lastSaved:0 };
	db = db || { lastSaved:0 };

	function best(key, deflt) {
		let b;
		if (!cl[key] || (db[key] && db.lastSaved>=cl.lastSaved))
			b = db[key];
		else
			b = cl[key];
		return b || deflt;
	}

	asset.setPlaylists(best('playlists', asset.getPlaylists()  || []));
	asset.setPlaylistsTracks(best('playlistsTracks', asset.getPlaylistsTracks() || {}));
	asset.setSelectedPlayLists(best('selectedPlayLists', asset.getSelectedPlayLists() || []));	
	asset.setScaletta(best('scaletta', asset.getScaletta() || []));
	let b = asset.getBlacklist() || [];
	for(var b1 of cl.blacklist ||[])
		if (!b.includes(b1))
			b.push(b1);
	for(var b1 of db.blacklist ||[])
		if (!b.includes(b1))
			b.push(b1);
	asset.setBlacklist(b);
}

async function updateAssetFromDB(profile) {
	// debugger;
	var d = await db2.get(spotlib.profile.id);
	if (d && d.playlists) 
		asset.setPlaylists(d.playlists);
	if (d && d.playlistsTracks) 
		asset.setPlaylistsTracks(d.playlistsTracks);
	if (d && d.selectedPlayLists) 
		asset.selectedPlayLists = d.selectedPlayLists;
	if (d && d.blacklist) 
		asset.setBlacklist(d.blacklist);
	if (d && d.scaletta) 
		asset.scaletta = clone(d.scaletta);
}

function resetSpotifyData() {
	asset.setPlaylists({});
	asset.setPlaylistsTracks({});
	updateAssetFromSpotify();
}