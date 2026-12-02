/* Умник: мост для Telegram (мини-приложение). Подменяет SDK Яндекс Игр (window.YaGames):
   реклама с наградой — через Adsgram, сохранения — облако Telegram (CloudStorage) + localStorage,
   сворачивание — пауза игры. ID рекламного блока Adsgram — в ADSGRAM_BLOCK_ID. */
(function () {
  'use strict';
  var ADSGRAM_BLOCK_ID = '';   // вписать ID блока «Reward» из кабинета Adsgram (только цифры)
  window.__UMNIK_PLATFORM = 'telegram';
  var tg = (window.Telegram && window.Telegram.WebApp) || null;
  try {
    if (tg) {
      tg.ready(); tg.expand();
      if (tg.disableVerticalSwipes) tg.disableVerticalSwipes();   // чтобы перетаскивание карт не сворачивало игру
      if (tg.setHeaderColor) tg.setHeaderColor('#1F5B45');
      if (tg.setBackgroundColor) tg.setBackgroundColor('#1F5B45');
    }
  } catch (e) {}

  var listeners = {};
  function fire(name) { (listeners[name] || []).slice().forEach(function (cb) { try { cb(); } catch (e) { console.error(e); } }); }
  try { if (tg && tg.onEvent) { tg.onEvent('deactivated', function () { fire('game_api_pause'); }); tg.onEvent('activated', function () { fire('game_api_resume'); }); } } catch (e) {}
  document.addEventListener('visibilitychange', function () { fire(document.hidden ? 'game_api_pause' : 'game_api_resume'); });

  function toast(text) {
    try {
      var el = document.createElement('div'); el.textContent = text; el.setAttribute('role', 'status');
      el.style.cssText = 'position:fixed;left:50%;bottom:12%;transform:translateX(-50%);max-width:86vw;background:rgba(20,20,20,.92);color:#fff;font:15px/1.35 sans-serif;padding:12px 16px;border-radius:10px;z-index:99999;text-align:center;pointer-events:none;transition:opacity .4s';
      document.body.appendChild(el);
      setTimeout(function () { el.style.opacity = '0'; }, 2600); setTimeout(function () { el.remove(); }, 3100);
    } catch (e) {}
  }
  var ctrl = null, busy = false;
  function controller() {
    if (ctrl) return ctrl;
    if (!ADSGRAM_BLOCK_ID || !window.Adsgram) return null;
    try { ctrl = window.Adsgram.init({ blockId: String(ADSGRAM_BLOCK_ID) }); } catch (e) { ctrl = null; }
    return ctrl;
  }
  function show(kind, opts) {
    var cb = (opts && opts.callbacks) || {};
    var c = controller();
    if (!c || busy) {
      setTimeout(function () {
        if (kind === 'rewarded') { toast('Ролик сейчас недоступен. Попробуйте чуть позже.'); cb.onError && cb.onError(new Error('no ads')); }
        cb.onClose && cb.onClose(false);
      }, 0);
      return;
    }
    busy = true;
    try { cb.onOpen && cb.onOpen(); } catch (e) {}
    c.show().then(function (r) {
      busy = false;
      var ok = !!(r && r.done);
      if (ok && kind === 'rewarded') { try { cb.onRewarded && cb.onRewarded(); } catch (e) { console.error(e); } }
      cb.onClose && cb.onClose(ok);
    }).catch(function (r) {
      busy = false;
      if (kind === 'rewarded' && r && r.error) { toast('Ролик сейчас недоступен. Попробуйте чуть позже.'); cb.onError && cb.onError(new Error(r.description || 'ad error')); }
      cb.onClose && cb.onClose(false);
    });
  }

  var SAVE_KEY = 'umnik_tg_player_data', STATS_KEY = 'umnik_tg_player_stats';
  function readJSON(k) { try { return JSON.parse(localStorage.getItem(k) || '{}') || {}; } catch (e) { return {}; } }
  function writeJSON(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function pick(o, keys) { if (!keys || !keys.length) return o; var r = {}; keys.forEach(function (k) { if (k in o) r[k] = o[k]; }); return r; }
  var cloud = tg && tg.CloudStorage && tg.isVersionAtLeast && tg.isVersionAtLeast('6.9') ? tg.CloudStorage : null;
  function cloudGet() {
    return new Promise(function (ok) {
      if (!cloud) return ok(null);
      try { cloud.getItem(SAVE_KEY, function (err, v) { if (err || !v) return ok(null); try { ok(JSON.parse(v)); } catch (e) { ok(null); } }); } catch (e) { ok(null); }
    });
  }
  function cloudSet(obj) {
    if (!cloud) return;
    try { var s = JSON.stringify(obj); if (s.length <= 4000) cloud.setItem(SAVE_KEY, s, function () {}); } catch (e) {}
  }
  var player = {
    getMode: function () { return 'lite'; }, isAuthorized: function () { return false; },
    getUniqueID: function () { try { return 'tg-' + tg.initDataUnsafe.user.id; } catch (e) { return 'tg-local'; } },
    getName: function () { return ''; }, getPhoto: function () { return ''; },
    getData: function (keys) {
      return cloudGet().then(function (c) {
        var local = readJSON(SAVE_KEY);
        var data = c || local;
        if (c) writeJSON(SAVE_KEY, c);
        return pick(data, keys);
      });
    },
    setData: function (data) {
      var c = readJSON(SAVE_KEY);
      for (var k in data) if (Object.prototype.hasOwnProperty.call(data, k)) c[k] = data[k];
      writeJSON(SAVE_KEY, c); cloudSet(c); return Promise.resolve(true);
    },
    getStats: function (keys) { return Promise.resolve(pick(readJSON(STATS_KEY), keys)); },
    setStats: function (s) { var c = readJSON(STATS_KEY); for (var k in s) c[k] = s[k]; writeJSON(STATS_KEY, c); return Promise.resolve(true); },
    incrementStats: function (s) { var c = readJSON(STATS_KEY); for (var k in s) c[k] = (c[k] || 0) + s[k]; writeJSON(STATS_KEY, c); return Promise.resolve(c); }
  };
  var plat = tg && tg.platform || '';
  var mobile = /^(android|ios)/.test(plat) || (!plat && /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent));
  var noop = function () {}, resolved = function (v) { return function () { return Promise.resolve(v); }; };
  var ysdk = {
    environment: { app: { id: 'telegram' }, browser: { lang: 'ru' }, i18n: { lang: 'ru', tld: 'ru' }, payload: null },
    deviceInfo: { type: mobile ? 'mobile' : 'desktop', isMobile: function () { return mobile; }, isDesktop: function () { return !mobile; }, isTablet: function () { return false; }, isTV: function () { return false; } },
    adv: {
      showFullscreenAdv: function (o) { var cb = (o && o.callbacks) || {}; setTimeout(function () { cb.onClose && cb.onClose(false); }, 0); },
      showRewardedVideo: function (o) { show('rewarded', o); },
      showBannerAdv: resolved({ stickyAdvIsShowing: false, reason: 'UNKNOWN' }),
      hideBannerAdv: resolved({ stickyAdvIsShowing: false }),
      getBannerAdvStatus: resolved({ stickyAdvIsShowing: false, reason: 'UNKNOWN' })
    },
    features: { LoadingAPI: { ready: noop }, GameplayAPI: { start: noop, stop: noop }, GamesAPI: { getAllGames: resolved({ games: [], developerURL: '' }), getGameByID: resolved({ isAvailable: false }) } },
    shortcut: { canShowPrompt: resolved({ canShow: false }), showPrompt: resolved({ outcome: 'rejected' }) },
    clipboard: { writeText: function (t) { try { return navigator.clipboard.writeText(t); } catch (e) { return Promise.resolve(); } } },
    serverTime: function () { return Date.now(); },
    getPlayer: function () { return Promise.resolve(player); },
    getStorage: function () { return Promise.resolve(window.localStorage); },
    getFlags: resolved({}),
    getLeaderboards: function () { return Promise.reject(new Error('no leaderboards on telegram')); },
    getPayments: function () { return Promise.reject(new Error('no payments on telegram')); },
    isAvailableMethod: function (n) { return Promise.resolve(/^(adv\.|player\.(get|set)Data|features\.(LoadingAPI|GameplayAPI))/.test(n || '')); },
    dispatchEvent: function () { return Promise.resolve(); },
    on: function (n, cb) { (listeners[n] = listeners[n] || []).push(cb); return function () { ysdk.off(n, cb); }; },
    off: function (n, cb) { var l = listeners[n] || []; var i = l.indexOf(cb); if (i >= 0) l.splice(i, 1); },
    EVENTS: { HISTORY_BACK: 'HISTORY_BACK' }
  };
  window.YaGames = { init: function () { return Promise.resolve(ysdk); } };
  window.__umnikYsdk = ysdk;
})();
