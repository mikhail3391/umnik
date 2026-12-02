/* Умник: мост для VK Игр. Подменяет SDK Яндекс Игр (window.YaGames):
   реклама с наградой — через VK Bridge (VKWebAppShowNativeAds, reward),
   сохранения — localStorage, сворачивание ВК — пауза игры. */
(function () {
  'use strict';
  window.__UMNIK_PLATFORM = 'vk';
  var vb = window.vkBridge || null;
  function send(m, p) { return vb ? vb.send(m, p || {}) : Promise.reject(new Error('no vkBridge')); }
  send('VKWebAppInit').catch(function () {});

  var listeners = {};
  function fire(name) { (listeners[name] || []).slice().forEach(function (cb) { try { cb(); } catch (e) { console.error(e); } }); }
  if (vb && vb.subscribe) vb.subscribe(function (e) {
    var t = e && e.detail && e.detail.type;
    if (t === 'VKWebAppViewHide') fire('game_api_pause');
    else if (t === 'VKWebAppViewRestore') fire('game_api_resume');
  });
  document.addEventListener('visibilitychange', function () { fire(document.hidden ? 'game_api_pause' : 'game_api_resume'); });

  function toast(text) {
    try {
      var el = document.createElement('div'); el.textContent = text; el.setAttribute('role', 'status');
      el.style.cssText = 'position:fixed;left:50%;bottom:12%;transform:translateX(-50%);max-width:86vw;background:rgba(20,20,20,.92);color:#fff;font:15px/1.35 sans-serif;padding:12px 16px;border-radius:10px;z-index:99999;text-align:center;pointer-events:none;transition:opacity .4s';
      document.body.appendChild(el);
      setTimeout(function () { el.style.opacity = '0'; }, 2600); setTimeout(function () { el.remove(); }, 3100);
    } catch (e) {}
  }
  var busy = false;
  function show(kind, opts) {
    var cb = (opts && opts.callbacks) || {};
    var fmt = kind === 'rewarded' ? 'reward' : 'interstitial';
    if (busy) { setTimeout(function () { cb.onClose && cb.onClose(false); }, 0); return; }
    busy = true;
    try { cb.onOpen && cb.onOpen(); } catch (e) {}
    send('VKWebAppShowNativeAds', { ad_format: fmt }).then(function (d) {
      busy = false;
      var ok = !!(d && d.result);
      if (ok && kind === 'rewarded') { try { cb.onRewarded && cb.onRewarded(); } catch (e) { console.error(e); } }
      if (!ok && kind === 'rewarded') toast('Ролик сейчас недоступен. Попробуйте чуть позже.');
      cb.onClose && cb.onClose(ok);
    }).catch(function (err) {
      busy = false;
      if (kind === 'rewarded') { toast('Ролик сейчас недоступен. Попробуйте чуть позже.'); cb.onError && cb.onError(err); }
      cb.onClose && cb.onClose(false);
    });
  }

  var SAVE_KEY = 'umnik_vk_player_data', STATS_KEY = 'umnik_vk_player_stats';
  function readJSON(k) { try { return JSON.parse(localStorage.getItem(k) || '{}') || {}; } catch (e) { return {}; } }
  function writeJSON(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function pick(o, keys) { if (!keys || !keys.length) return o; var r = {}; keys.forEach(function (k) { if (k in o) r[k] = o[k]; }); return r; }
  var player = {
    getMode: function () { return 'lite'; }, isAuthorized: function () { return false; },
    getUniqueID: function () { return 'vk-local'; }, getName: function () { return ''; }, getPhoto: function () { return ''; },
    getData: function (keys) { return Promise.resolve(pick(readJSON(SAVE_KEY), keys)); },
    setData: function (data) { var c = readJSON(SAVE_KEY); for (var k in data) if (Object.prototype.hasOwnProperty.call(data, k)) c[k] = data[k]; writeJSON(SAVE_KEY, c); return Promise.resolve(true); },
    getStats: function (keys) { return Promise.resolve(pick(readJSON(STATS_KEY), keys)); },
    setStats: function (s) { var c = readJSON(STATS_KEY); for (var k in s) c[k] = s[k]; writeJSON(STATS_KEY, c); return Promise.resolve(true); },
    incrementStats: function (s) { var c = readJSON(STATS_KEY); for (var k in s) c[k] = (c[k] || 0) + s[k]; writeJSON(STATS_KEY, c); return Promise.resolve(c); }
  };
  var plat = (/[?&]vk_platform=([^&]+)/.exec(location.search) || [])[1] || '';
  var mobile = /^mobile/.test(plat) || (!plat && /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent));
  var noop = function () {}, resolved = function (v) { return function () { return Promise.resolve(v); }; };
  var ysdk = {
    environment: { app: { id: 'vk' }, browser: { lang: 'ru' }, i18n: { lang: 'ru', tld: 'ru' }, payload: null },
    deviceInfo: { type: mobile ? 'mobile' : 'desktop', isMobile: function () { return mobile; }, isDesktop: function () { return !mobile; }, isTablet: function () { return false; }, isTV: function () { return false; } },
    adv: {
      showFullscreenAdv: function (o) { show('interstitial', o); },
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
    getLeaderboards: function () { return Promise.reject(new Error('no leaderboards on vk')); },
    getPayments: function () { return Promise.reject(new Error('no payments on vk')); },
    isAvailableMethod: function (n) { return Promise.resolve(/^(adv\.|player\.(get|set)Data|features\.(LoadingAPI|GameplayAPI))/.test(n || '')); },
    dispatchEvent: function () { return Promise.resolve(); },
    on: function (n, cb) { (listeners[n] = listeners[n] || []).push(cb); return function () { ysdk.off(n, cb); }; },
    off: function (n, cb) { var l = listeners[n] || []; var i = l.indexOf(cb); if (i >= 0) l.splice(i, 1); },
    EVENTS: { HISTORY_BACK: 'HISTORY_BACK' }
  };
  window.YaGames = { init: function () { return Promise.resolve(ysdk); } };
  window.__umnikYsdk = ysdk;
})();
