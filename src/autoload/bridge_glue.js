// Связка с Playgama Bridge (сессия 64) — тот же интерфейс window.GodotYSDK, что у ysdk_glue.js (Яндекс): YSDK вызывает
// init/poll/showInterstitial/… и разбирает события очереди. Подключается вместо ysdk_glue.js в сборке
// tools/build.mjs --platform bridge (core/platform.js). Bridge (playgama-bridge.js — первый скрипт index.html)
// к запуску game.js уже инициализирован оболочкой (bridge.initialize до загрузки игры).
// Что делает площадка, связка узнаёт у Bridge и отдаёт в B.caps (YSDK.caps): лидерборды — только если их можно
// показать в игре (leaderboards.type 'in_game'), вход — player.isAuthorizationSupported. Магазина и оценки в этой сборке
// нет (initPayments -> pay_failed, checkReview -> нельзя). Облака как у Яндекса нет: сохранения пишет сам Storage через
// bridge.storage, поэтому 'cloud' приходит пустым сразу (GameState.merge_save_data({}) ничего не меняет).
// Реклама: Bridge сообщает состояния loading/opened/rewarded/closed/failed; межстраничную раньше паузы Bridge
// (minimumDelayBetweenInterstitial) он не показывает — состояние failed, а если оно уже было failed, событий нет:
// тогда «не показалась» отвечаем сами, иначе YSDK ждал бы AD_OPEN_TIMEOUT_MS.
/* eslint-disable */
export function installBridgeGlue() {
	if (typeof window === 'undefined' || window.GodotYSDK) { return; }
	var queue = [];
	var B = { caps: null, lbType: 'not_available' };
	function push(name, data) { queue.push([name, data === undefined ? null : data]); }
	function bridge() { var b = window.bridge; return b && b.isInitialized ? b : null; }
	function ev(name) { var b = window.bridge; return (b && b.EVENT_NAME && b.EVENT_NAME[name]) || name.toLowerCase(); }
	B.poll = function () {
		if (queue.length === 0) { return ""; }
		var s = JSON.stringify(queue);
		queue = [];
		return s;
	};
	function pl() { var b = bridge(); return b ? b.player : null; }
	function isAuth() { try { var p = pl(); return !!(p && p.isAuthorized); } catch (e) { return false; } }
	function uid() { try { var p = pl(); return p && p.id != null ? String(p.id) : ""; } catch (e) { return ""; } }
	function pushAuth(cancelled) { push("auth", { authorized: isAuth(), id: uid(), cancelled: !!cancelled }); }
	function lbInGame() { return B.lbType === 'in_game'; }
	B.init = function () {
		var b = bridge();
		if (!b) { push("init_failed", "bridge not initialized"); return; }
		var lang = "", device = "";
		try { lang = String(b.platform.language || ""); } catch (e) {}
		try { device = String(b.device.type || ""); } catch (e) {}
		try { B.lbType = String(b.leaderboards.type || 'not_available'); } catch (e) { B.lbType = 'not_available'; }
		var authOk = false;
		try { authOk = !!b.player.isAuthorizationSupported; } catch (e) {}
		// Сессия 65: rewarded — есть ли награда за рекламу на площадке (иначе YSDK.is_rewarded_available() = false: подсказки
		// без рекламы, в окне сердец нет «смотреть рекламу» — как в Яндекс-сборке без SDK).
		var rewOk = false;
		try { rewOk = !!b.advertisement.isRewardedSupported; } catch (e) {}
		B.caps = { leaderboards: lbInGame(), auth: authOk && lbInGame(), review: false, rewarded: rewOk, platform: String(b.platform.id || "") };
		// Пауза и звук площадки — события модуля platform (Bridge 2.5.3 пересылает их туда: platform._forwardEvent).
		try {
			var pe = b.platform && typeof b.platform.on === 'function' ? b.platform : b;
			pe.on(ev('PAUSE_STATE_CHANGED'), function (paused) { push("api_pause", !!paused); });
			pe.on(ev('AUDIO_STATE_CHANGED'), function (on) { push("audio", !!on); });
		} catch (e) {}
		try {
			b.advertisement.on(ev('INTERSTITIAL_STATE_CHANGED'), function (st) {
				B._interEvent = true;
				if (st === 'opened') { push("inter_open"); }
				else if (st === 'closed') { push("inter_close", true); }
				else if (st === 'failed') { push("inter_close", false); }
			});
			b.advertisement.on(ev('REWARDED_STATE_CHANGED'), function (st) {
				B._rewEvent = true;
				if (st === 'opened') { push("rew_open"); }
				else if (st === 'rewarded') { push("rew_reward"); }
				else if (st === 'closed' || st === 'failed') { push("rew_close"); }
			});
		} catch (e) {}
		document.addEventListener("visibilitychange", function () { push("visible", !document.hidden); });
		push("init", { lang: lang, device: device });
		try { if (b.platform.isPaused) { push("api_pause", true); } } catch (e) {}
		try { if (b.platform.isAudioEnabled === false) { push("audio", false); } } catch (e) {}
		pushAuth(false);
		push("cloud", {});
	};
	function send(msg) {
		try { var b = bridge(); var r = b ? b.platform.sendMessage(msg) : null; if (r && r.catch) { r.catch(function () {}); } } catch (e) {}
	}
	B.loadingReady = function () {
		try { var b = bridge(); if (b && b.setGameLoadingProgress) { b.setGameLoadingProgress(100); } } catch (e) {}
		send('game_ready');
	};
	B.gameplay = function (active) { send(active ? 'gameplay_started' : 'gameplay_stopped'); };
	B.loadFlags = function (defaultsJson) {
		var d = {};
		try { d = JSON.parse(defaultsJson) || {}; } catch (e) {}
		push("flags", d); // удалённых флагов нет — значения по умолчанию
	};
	B.showBanner = function () { push("banner", { showing: false, reason: "unsupported" }); };
	B.hideBanner = function () {};
	B.showInterstitial = function () {
		var b = bridge();
		try {
			if (!b || !b.advertisement.isInterstitialSupported) { push("inter_close", false); return; }
			B._interEvent = false;
			b.advertisement.showInterstitial();
			if (!B._interEvent && b.advertisement.interstitialState === 'failed') { push("inter_close", false); }
		} catch (e) { push("inter_close", false); }
	};
	B.showRewarded = function () {
		var b = bridge();
		try {
			if (!b || !b.advertisement.isRewardedSupported) { push("rew_close"); return; }
			B._rewEvent = false;
			b.advertisement.showRewarded();
			if (!B._rewEvent && b.advertisement.rewardedState === 'failed') { push("rew_close"); }
		} catch (e) { push("rew_close"); }
	};
	B.saveData = function (json) {}; // сохранения — Storage через bridge.storage
	B.setScore = function (name, score) {
		var b = bridge();
		if (!b || !lbInGame()) { return; }
		try {
			b.leaderboards.setScore(name, score).then(function () { push("score_set", { name: name, score: score }); }).catch(function () {});
		} catch (e) {}
	};
	B.lbEntries = function (name, top, around) {
		function fail(code) { push("lb", { name: name, error: String((code && code.message) || code || "ERROR") }); }
		var b = bridge();
		if (!b || !lbInGame()) { fail("UNAVAILABLE"); return; }
		try {
			b.leaderboards.getEntries(name).then(function (list) {
				list = Array.isArray(list) ? list.slice() : [];
				list.sort(function (x, y) { return (Number(x && x.rank) || 1e9) - (Number(y && y.rank) || 1e9); });
				var me = uid(), myIdx = -1;
				for (var i = 0; i < list.length; i++) { if (me !== "" && String((list[i] || {}).id) === me) { myIdx = i; break; } }
				var out = { name: name, userRank: myIdx >= 0 ? (Number(list[myIdx].rank) || myIdx + 1) : 0, entries: [] };
				for (var k = 0; k < list.length; k++) {
					var near = myIdx >= 0 && Math.abs(k - myIdx) <= around;
					if (k >= top && !near) { continue; }
					var e = list[k] || {};
					out.entries.push({ rank: Number(e.rank) || k + 1, score: Number(e.score) || 0, name: String(e.name || ""), id: String(e.id == null ? "" : e.id) });
				}
				push("lb", out);
			}).catch(fail);
		} catch (e) { fail(e); }
	};
	B.openAuth = function () {
		var b = bridge();
		try {
			if (!b || !b.player.isAuthorizationSupported) { pushAuth(true); return; }
			b.player.authorize().then(function () { pushAuth(false); }).catch(function () { pushAuth(true); });
		} catch (e) { pushAuth(true); }
	};
	B.checkReview = function () { push("can_review", { value: false, reason: "UNAVAILABLE" }); };
	B.requestReview = function () { push("review", { value: false, reason: "UNAVAILABLE" }); };
	B.initPayments = function () { push("pay_failed", "UNAVAILABLE"); };
	B.loadPurchases = function () { push("purchases_failed", "UNAVAILABLE"); };
	B.purchase = function (id) { push("purchase", { id: id, ok: false, reason: "UNAVAILABLE" }); };
	B.consume = function (token) {};
	window.GodotYSDK = B;
}
