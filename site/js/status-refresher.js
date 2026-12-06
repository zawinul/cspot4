

function spotStatusRefresher(onStatusData){
	const PERIOD = 5000;
	let currPromise;
	let running = false;

	if (spotStatusRefresher.interval)
		clearInterval(spotStatusRefresher.interval);

	spotStatusRefresher.interval = setInterval(trigger, PERIOD);

	function trigger() {
		if (running)
			return;
		running = true;
		$('.statusled').show();
		currPromise = spotlib.getStatus();

		currPromise.then(onData).catch(onFail).finally(function() {
			$('.statusled').hide();
			running=false;
		});
	}
	
	function onData(data) {
		try {
			onStatusData(data);
		}catch(e) {
			console.log(e);
		}
	}

	function onFail(e) {
		try {
			console.log('on fail',e);
			$('.statusled').hide();
		}catch(e) {
			console.log(e);
		}
	}

	function refresh() {
		trigger();
		return currPromise;
	}

	spotlib.initialized.then(trigger);


	return {
		refresh
	}
}