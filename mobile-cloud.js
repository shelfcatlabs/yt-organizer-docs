/**
 * ShelfCat Mobile Companion — Google Drive appDataFolder 自動同期クライアント（方式 A）
 * - 開発者サーバー 0 台：ユーザー自身の Google Drive アプリ専用領域（appDataFolder）と直接通信
 * - ゼロトラッキング：ユーザーが明示的に「Google で接続」を押すまで外部スクリプトは一切読み込まない
 * - 有効化方法：下の GDRIVE_CLIENT_ID に Google Cloud Console で発行した Web OAuth Client ID を設定するだけ
 *   （手順は docs/GOOGLE_DRIVE_SYNC_SETUP.md を参照）
 */
(function (global) {
  'use strict';

  // Google Cloud Console で発行した Web 用 OAuth 2.0 クライアント ID をここに設定すると自動点灯
  var GDRIVE_CLIENT_ID = '950372003301-l7hircllbhm4bsbcmepr9vobidjrnuhr.apps.googleusercontent.com';

  var SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
  var PACK_FILENAME = 'shelfcat_mobile_pack.json';
  var PATCH_FILENAME = 'shelfcat_mobile_patch.json';
  var GIS_SRC = 'https://accounts.google.com/gsi/client';

  var accessToken = '';
  var tokenExpiresAt = 0;
  var tokenClient = null;
  var gisLoadPromise = null;

  // 期限内のトークンはこの端末に保存し、開き直しても認証なしで使う
  var TOKEN_KEY = 'shelfcat_gdrive_token_v1';

  function saveToken(token, expiresAt) {
    accessToken = token;
    tokenExpiresAt = expiresAt;
    try {
      if (token) global.localStorage.setItem(TOKEN_KEY, JSON.stringify({ t: token, e: expiresAt }));
      else global.localStorage.removeItem(TOKEN_KEY);
    } catch (_e) { /* 保存できない環境ではメモリのみ */ }
  }

  try {
    var saved = JSON.parse(global.localStorage.getItem(TOKEN_KEY) || 'null');
    if (saved && saved.t && Number(saved.e) > Date.now() + 15000) {
      accessToken = String(saved.t);
      tokenExpiresAt = Number(saved.e);
    } else if (saved) {
      saveToken('', 0);
    }
  } catch (_e) { /* 無視 */ }

  function isConfigured() {
    return Boolean(GDRIVE_CLIENT_ID && GDRIVE_CLIENT_ID.trim());
  }

  function isConnected() {
    return Boolean(accessToken && Date.now() < tokenExpiresAt - 15000);
  }

  function loadGisScript() {
    if (global.google && global.google.accounts && global.google.accounts.oauth2) {
      return Promise.resolve();
    }
    if (gisLoadPromise) return gisLoadPromise;
    gisLoadPromise = new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = GIS_SRC;
      s.async = true;
      s.defer = true;
      s.onload = function () { resolve(); };
      s.onerror = function () { reject(new Error('GIS_LOAD_FAILED')); };
      document.head.appendChild(s);
    });
    return gisLoadPromise;
  }

  function requestToken(promptMode) {
    if (!isConfigured()) {
      return Promise.reject(new Error('NOT_CONFIGURED'));
    }
    return loadGisScript().then(function () {
      return new Promise(function (resolve, reject) {
        if (!tokenClient) {
          tokenClient = global.google.accounts.oauth2.initTokenClient({
            client_id: GDRIVE_CLIENT_ID.trim(),
            scope: SCOPE,
            callback: function () {},
            error_callback: function () {}
          });
        }
        tokenClient.callback = function (resp) {
          if (resp && resp.error) {
            reject(new Error(resp.error));
            return;
          }
          var expiresIn = Number(resp && resp.expires_in) || 3500;
          saveToken(resp && resp.access_token ? resp.access_token : '', Date.now() + expiresIn * 1000);
          resolve(accessToken);
        };
        // 認証の窓が閉じられた・ブロックされた場合
        tokenClient.error_callback = function (err) {
          reject(new Error((err && err.type) || 'AUTH_CANCELED'));
        };
        tokenClient.requestAccessToken({ prompt: promptMode || '' });
      });
    });
  }

  function ensureToken() {
    if (isConnected()) return Promise.resolve(accessToken);
    return requestToken('');
  }

  function driveFetch(url, opts) {
    return ensureToken().then(function (token) {
      var headers = Object.assign({ Authorization: 'Bearer ' + token }, (opts && opts.headers) || {});
      return fetch(url, Object.assign({}, opts, { headers: headers }));
    }).then(function (res) {
      if (res.status === 401) saveToken('', 0);
      if (!res.ok) {
        return res.json().catch(function () { return null; }).then(function (errJson) {
          var detail = errJson && errJson.error && errJson.error.message ? errJson.error.message : '';
          throw new Error(detail ? ('DRIVE_HTTP_' + res.status + ': ' + detail) : ('DRIVE_HTTP_' + res.status));
        });
      }
      return res;
    });
  }

  function findAppDataFileId(filename) {
    var q = encodeURIComponent("name='" + filename + "' and 'appDataFolder' in parents and trashed=false");
    var url = 'https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&orderBy=modifiedTime%20desc&fields=files(id,name,modifiedTime)&q=' + q;
    return driveFetch(url, { method: 'GET' })
      .then(function (res) { return res.json(); })
      .then(function (data) {
        var files = data && Array.isArray(data.files) ? data.files : [];
        return files.length > 0 ? files[0].id : null;
      });
  }

  function pullPack() {
    return findAppDataFileId(PACK_FILENAME).then(function (fileId) {
      if (!fileId) return null;
      var url = 'https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(fileId) + '?alt=media';
      return driveFetch(url, { method: 'GET' }).then(function (res) { return res.json(); });
    });
  }

  function pushPatch(patchObj) {
    var jsonBody = JSON.stringify(patchObj || {});
    return findAppDataFileId(PATCH_FILENAME).then(function (fileId) {
      if (fileId) {
        var updateUrl = 'https://www.googleapis.com/upload/drive/v3/files/' + encodeURIComponent(fileId) + '?uploadType=media';
        return driveFetch(updateUrl, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json; charset=UTF-8' },
          body: jsonBody
        }).then(function (res) { return res.json(); });
      }
      var boundary = 'shelfcat_boundary_' + Date.now();
      var meta = JSON.stringify({ name: PATCH_FILENAME, parents: ['appDataFolder'] });
      var multipart = ''
        + '--' + boundary + '\r\n'
        + 'Content-Type: application/json; charset=UTF-8\r\n\r\n'
        + meta + '\r\n'
        + '--' + boundary + '\r\n'
        + 'Content-Type: application/json; charset=UTF-8\r\n\r\n'
        + jsonBody + '\r\n'
        + '--' + boundary + '--';
      var createUrl = 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart';
      return driveFetch(createUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'multipart/related; boundary=' + boundary },
        body: multipart
      }).then(function (res) { return res.json(); });
    });
  }

  // この端末のトークンを破棄するだけ。許可の取り消しは PC 側の接続も切れるため行わない
  function disconnect() {
    saveToken('', 0);
  }

  global.ShelfCatMobileCloud = {
    isConfigured: isConfigured,
    isConnected: isConnected,
    // 同意画面は初回（または許可の取り消し後）だけ表示される
    connect: function () { return requestToken(''); },
    pullPack: pullPack,
    pushPatch: pushPatch,
    disconnect: disconnect
  };
})(window);
