// .
async function choosePlaylists(title, playlists) {
	var promResolve;
	var prom = new Promise(function(resolve, reject){
		promResolve = resolve;
	});

	if (!choosePlaylists.css)
		choosePlaylists.css = $(`<link rel="stylesheet" type="text/css" href="site/css/select-playlists.css">`).appendTo('head'); 

	var div = $('<div/>').appendTo('body')
	if (!choosePlaylists.html) 
		choosePlaylists.html = await $.get('site/select-playlists.html');
	div.html(choosePlaylists.html);

	$('.select-playlist-div .title').text(title);

	var template = $('.template', div).removeClass('template');
	template.detach();
	var container = $('.middle', div);

	$('.pl-all', div).click(function(evt){
		evt.preventDefault();
		$('.item', div).addClass('selected');
	});

	$('.pl-none', div).click(function(evt) {
		evt.preventDefault();
		$('.item', div).removeClass('selected');
	});
	$('.item', div).remove();
	var selectedPlaylists = asset.getSelectedPlayLists() || [];
	$('.okbutton', div).click(()=>close(true));
	$('.cancelbutton', div).click(()=>close(false));

	for(var pl of playlists) {
		var plButton = template.clone().appendTo(container).text(pl.name).addClass('item').attr('id',pl.id);
		plButton.data('pl', pl.id);
		plButton.click(function () {
			$(this).toggleClass('selected');
		});
		if (pl.selected)
			plButton.addClass('selected');
		// plButton.toggleClass('selected', selectedPlaylists.length == 0 || selectedPlaylists.indexOf(pl.id) >= 0);
	}

	function close(ok) {
		$('.okbutton', '.select-playlist-div').remove();
		var arr = [];
		$('.selected', div).each(function(){
			arr.push($(this).data('pl'));
		})
		promResolve({ arr, ok });
		div.remove();
	}

	var ret = await prom;
	return ret;
}
