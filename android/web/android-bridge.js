/*
 * Умник: мост для Android-версии (RuStore).
 * Подменяет SDK Яндекс Игр (window.YaGames) так, что игра работает без изменений:
 *  - реклама идёт через Yandex Mobile Ads (нативный объект UmnikAndroid);
 *  - сохранения — в localStorage внутри приложения;
 *  - сворачивание приложения ставит игру и звук на паузу.
 */
(function () {
  'use strict';
  var native = window.UmnikAndroid || null;
  window.__UMNIK_PLATFORM = 'android';

  // ---------- события SDK (game_api_pause / game_api_resume) ----------
  var listeners = {};
  function fire(name) {
    (listeners[name] || []).slice().forEach(function (cb) { try { cb(); } catch (e) { console.error(e); } });
  }

  // Сворачивание приложения (вызывает MainActivity).
  window.__umnikLifecycle = function (state) {
    // Игра сама глушит музыку и останавливает разметку геймплея по этим событиям.
    fire(state === 'pause' ? 'game_api_pause' : 'game_api_resume');
  };

  // ---------- реклама ----------
  var pending = {};
  var seq = 0;
  window.__umnikAds = {
    _event: function (id, ev, shown) {
      var p = pending[id];
      if (!p) return;
      var cb = p.callbacks || {};
      try {
        if (ev === 'open') { cb.onOpen && cb.onOpen(); }
        else if (ev === 'rewarded') { cb.onRewarded && cb.onRewarded(); }
        else if (ev === 'close') {
          delete pending[id];
          cb.onClose && cb.onClose(!!shown);
        } else if (ev === 'error') {
          delete pending[id];
          toast('Ролик сейчас недоступен. Проверьте интернет и попробуйте чуть позже.');
          cb.onError && cb.onError(new Error('ad not available'));
        }
      } catch (e) { console.error(e); }
    }
  };
  function toast(text) {
    try {
      var el = document.createElement('div');
      el.textContent = text;
      el.setAttribute('role', 'status');
      el.style.cssText = 'position:fixed;left:50%;bottom:12%;transform:translateX(-50%);max-width:86vw;' +
        'background:rgba(20,20,20,.92);color:#fff;font:15px/1.35 sans-serif;padding:12px 16px;border-radius:10px;' +
        'z-index:99999;text-align:center;pointer-events:none;transition:opacity .4s';
      document.body.appendChild(el);
      setTimeout(function () { el.style.opacity = '0'; }, 2600);
      setTimeout(function () { el.remove(); }, 3100);
    } catch (e) {}
  }

  function show(kind, opts) {
    var callbacks = (opts && opts.callbacks) || {};
    var id = 'a' + (++seq);
    if (!native) {
      // Без нативной части (например, открыли в браузере) — делаем вид, что рекламы нет.
      setTimeout(function () {
        if (kind === 'rewarded') { callbacks.onError && callbacks.onError(new Error('no native')); }
        callbacks.onClose && callbacks.onClose(false);
      }, 0);
      return;
    }
    pending[id] = { callbacks: callbacks };
    if (kind === 'rewarded') native.showRewarded(id); else native.showInterstitial(id);
  }

  // ---------- хранилище и игрок ----------
  var SAVE_KEY = 'umnik_android_player_data';
  var STATS_KEY = 'umnik_android_player_stats';
  function readJSON(k) { try { return JSON.parse(localStorage.getItem(k) || '{}') || {}; } catch (e) { return {}; } }
  function writeJSON(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function pick(obj, keys) {
    if (!keys || !keys.length) return obj;
    var r = {}; keys.forEach(function (k) { if (k in obj) r[k] = obj[k]; }); return r;
  }
  var player = {
    getMode: function () { return 'lite'; },
    isAuthorized: function () { return false; },
    getUniqueID: function () { return 'android-local'; },
    getName: function () { return ''; },
    getPhoto: function () { return ''; },
    getData: function (keys) { return Promise.resolve(pick(readJSON(SAVE_KEY), keys)); },
    setData: function (data, flush) {
      var cur = readJSON(SAVE_KEY);
      for (var k in data) if (Object.prototype.hasOwnProperty.call(data, k)) cur[k] = data[k];
      writeJSON(SAVE_KEY, cur); return Promise.resolve(true);
    },
    getStats: function (keys) { return Promise.resolve(pick(readJSON(STATS_KEY), keys)); },
    setStats: function (s) { var cur = readJSON(STATS_KEY); for (var k in s) cur[k] = s[k]; writeJSON(STATS_KEY, cur); return Promise.resolve(true); },
    incrementStats: function (s) { var cur = readJSON(STATS_KEY); for (var k in s) cur[k] = (cur[k] || 0) + s[k]; writeJSON(STATS_KEY, cur); return Promise.resolve(cur); }
  };

  var noop = function () {};
  var resolved = function (v) { return function () { return Promise.resolve(v); }; };

  var ysdk = {
    environment: {
      app: { id: 'android' },
      browser: { lang: 'ru' },
      i18n: { lang: 'ru', tld: 'ru' },
      payload: null
    },
    deviceInfo: {
      type: 'mobile',
      isMobile: function () { return true; },
      isDesktop: function () { return false; },
      isTablet: function () { return false; },
      isTV: function () { return false; }
    },
    adv: {
      showFullscreenAdv: function (o) { show('interstitial', o); },
      showRewardedVideo: function (o) { show('rewarded', o); },
      showBannerAdv: resolved({ stickyAdvIsShowing: false, reason: 'UNKNOWN' }),
      hideBannerAdv: resolved({ stickyAdvIsShowing: false }),
      getBannerAdvStatus: resolved({ stickyAdvIsShowing: false, reason: 'UNKNOWN' })
    },
    features: {
      LoadingAPI: { ready: noop },
      GameplayAPI: { start: noop, stop: noop },
      GamesAPI: { getAllGames: resolved({ games: [], developerURL: '' }), getGameByID: resolved({ isAvailable: false }) }
    },
    shortcut: { canShowPrompt: resolved({ canShow: false }), showPrompt: resolved({ outcome: 'rejected' }) },
    clipboard: { writeText: function (t) { try { return navigator.clipboard.writeText(t); } catch (e) { return Promise.resolve(); } } },
    serverTime: function () { return Date.now(); },
    getPlayer: function () { return Promise.resolve(player); },
    getStorage: function () { return Promise.resolve(window.localStorage); },
    getFlags: resolved({}),
    getLeaderboards: function () { return Promise.reject(new Error('leaderboards are not available on android')); },
    getPayments: function () { return Promise.reject(new Error('payments are not available on android')); },
    isAvailableMethod: function (name) {
      return Promise.resolve(/^(adv\.|player\.(get|set)Data|features\.(LoadingAPI|GameplayAPI))/.test(name || ''));
    },
    dispatchEvent: function () { return Promise.resolve(); },
    on: function (name, cb) { (listeners[name] = listeners[name] || []).push(cb); return function () { ysdk.off(name, cb); }; },
    off: function (name, cb) { var l = listeners[name] || []; var i = l.indexOf(cb); if (i >= 0) l.splice(i, 1); },
    EVENTS: { HISTORY_BACK: 'HISTORY_BACK', ACCOUNT_SELECTION_DIALOG_OPENED: 'ACCOUNT_SELECTION_DIALOG_OPENED', ACCOUNT_SELECTION_DIALOG_CLOSED: 'ACCOUNT_SELECTION_DIALOG_CLOSED' }
  };

  // ---------- кнопка «назад» (вызывает MainActivity) ----------
  // Закрывает открытый лист игры. Вернёт false — приложение спросит «Выйти из игры?».
  window.__umnikBack = function () {
    var pairs = [['menu', 'menuClose'], ['ad', 'adNo'], ['finale', 'finBack'], ['rankUp', 'rankOk']];
    for (var i = 0; i < pairs.length; i++) {
      var ov = document.getElementById(pairs[i][0]);
      var btn = document.getElementById(pairs[i][1]);
      if (ov && !ov.hidden && btn) { btn.click(); return true; }
    }
    return false;
  };

  window.YaGames = { init: function () { return Promise.resolve(ysdk); } };
  window.__umnikYsdk = ysdk;
})();
