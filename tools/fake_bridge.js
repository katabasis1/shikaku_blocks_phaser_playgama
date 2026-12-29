// Поддельный Playgama Bridge (сессия 64) для node-тестов (tests/bridge.test.mjs) и smoke сборки --platform bridge
// (tools/smoke_boot.mjs). Только то, чем пользуется игра: platform / player / storage / advertisement / leaderboards /
// device, события on(). Настоящий Bridge 2.5.3 проверяется в Chromium: tools/bridge_e2e.mjs.
// Подключение: выполнить файл в контексте окна (window.bridge появится уже «инициализированным»), управлять через
// window.__fakeBridge: .log (вызовы), .store (хранилище), .opt (поведение), .emit(имя, значение), .ads(тип, состояния).
(function (W) {
	var opt = W.__fakeBridgeOptions || {};
	var o = {
		platform: opt.platform || 'playgama', language: opt.language || 'en', device: opt.device || 'desktop',
		lbType: opt.lbType || 'not_available', auth: !!opt.auth, interstitial: opt.interstitial !== false,
		rewarded: opt.rewarded !== false, rewardedResult: opt.rewardedResult || 'rewarded', // rewarded | closed | failed
		interstitialResult: opt.interstitialResult || 'closed', // closed | failed | failed_silent (уже failed, без событий)
		storageFail: !!opt.storageFail, store: opt.store || {},
	};
	var log = [], handlers = {};
	var EVENT_NAME = { PAUSE_STATE_CHANGED: 'pause_state_changed', AUDIO_STATE_CHANGED: 'audio_state_changed',
		INTERSTITIAL_STATE_CHANGED: 'interstitial_state_changed', REWARDED_STATE_CHANGED: 'rewarded_state_changed' };
	function on(name, fn) { (handlers[name] = handlers[name] || []).push(fn); }
	function emit(name, v) { (handlers[name] || []).forEach(function (fn) { fn(v); }); }
	function later(fn) { Promise.resolve().then(fn); }
	var adv = {
		on: on, interstitialState: null, rewardedState: null,
		get isInterstitialSupported() { return o.interstitial; },
		get isRewardedSupported() { return o.rewarded; },
		showInterstitial: function () {
			log.push(['showInterstitial']);
			if (o.interstitialResult === 'failed_silent') { adv.interstitialState = 'failed'; return; }
			var seq = o.interstitialResult === 'failed' ? ['loading', 'failed'] : ['loading', 'opened', 'closed'];
			seq.forEach(function (st) { later(function () { adv.interstitialState = st; emit(EVENT_NAME.INTERSTITIAL_STATE_CHANGED, st); }); });
		},
		showRewarded: function () {
			log.push(['showRewarded']);
			var seq = o.rewardedResult === 'failed' ? ['loading', 'failed'] :
				o.rewardedResult === 'closed' ? ['loading', 'opened', 'closed'] : ['loading', 'opened', 'rewarded', 'closed'];
			seq.forEach(function (st) { later(function () { adv.rewardedState = st; emit(EVENT_NAME.REWARDED_STATE_CHANGED, st); }); });
		},
	};
	var storage = {
		get: function (keys) {
			log.push(['storage.get', keys]);
			if (o.storageFail) { return Promise.reject(new Error('storage fail')); }
			var arr = Array.isArray(keys);
			var vals = (arr ? keys : [keys]).map(function (k) { return Object.prototype.hasOwnProperty.call(o.store, k) ? o.store[k] : null; });
			return Promise.resolve(arr ? vals : vals[0]);
		},
		set: function (keys, values) {
			log.push(['storage.set', keys]);
			if (o.storageFail) { return Promise.reject(new Error('storage fail')); }
			var ks = Array.isArray(keys) ? keys : [keys], vs = Array.isArray(keys) ? values : [values];
			ks.forEach(function (k, i) { o.store[k] = vs[i]; });
			return Promise.resolve();
		},
		delete: function (keys) {
			log.push(['storage.delete', keys]);
			(Array.isArray(keys) ? keys : [keys]).forEach(function (k) { delete o.store[k]; });
			return Promise.resolve();
		},
		flush: function () { log.push(['storage.flush']); return Promise.resolve(); }, // как в 2.5.3: отправить сразу
	};
	var lbEntries = opt.lbEntries || [{ id: 'p2', name: 'Bob', score: 90, rank: 2 }, { id: 'me', name: 'Me', score: 120, rank: 1 }];
	W.bridge = {
		isInitialized: true, EVENT_NAME: EVENT_NAME, on: on,
		initialize: function () { return Promise.resolve(); },
		setGameLoadingProgress: function (p) { log.push(['progress', p]); },
		platform: {
			on: on, get id() { return o.platform; }, get language() { return o.language; },
			isPaused: false, isAudioEnabled: true,
			sendMessage: function (m) { log.push(['message', m]); return Promise.resolve(); },
		},
		device: { get type() { return o.device; } },
		player: {
			get isAuthorizationSupported() { return o.auth; }, isAuthorized: !!opt.authorized, id: opt.authorized ? 'me' : null,
			authorize: function () { log.push(['authorize']); W.bridge.player.isAuthorized = true; W.bridge.player.id = 'me'; return Promise.resolve(); },
		},
		storage: storage,
		advertisement: adv,
		leaderboards: {
			get type() { return o.lbType; },
			setScore: function (id, s) { log.push(['setScore', id, s]); return Promise.resolve(); },
			getEntries: function (id) { log.push(['getEntries', id]); return Promise.resolve(lbEntries.slice()); },
		},
	};
	W.__fakeBridge = { log: log, store: o.store, opt: o, emit: emit, EVENT_NAME: EVENT_NAME };
}(typeof window !== 'undefined' ? window : globalThis));
