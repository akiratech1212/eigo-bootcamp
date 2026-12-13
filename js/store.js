// 記録の置き場所。設定（config.js）が無ければこの端末の中だけ（localStorage）、
// あれば Supabase の RPC に送る。どちらでも、まず端末に書いてから送る（電波が切れても消えない）。
(function () {
  'use strict';
  const LS_STATE = 'eb_state_v1';
  const LS_QUEUE = 'eb_queue_v1';
  const LS_KEY = 'eb_key_v1';
  const MAX_QUEUE = 5000; // 1 件 200 字ほど。端末の保存の上限（5MB）に収まる数
  const cfg = window.EB_CONFIG || {};
  const remoteReady = !!(cfg.supabaseUrl && cfg.anonKey);

  // 鍵を URL の ?k= に置いたままにする（無ければ外す）。iPhone の「ホーム画面に追加」で作ったアイコンは Safari と
  // 記録の置き場が別なので、URL に鍵が無いとアイコンから開いたときに先生とつながらない（2026-12-13 実例・WebKit bug 181849）。
  // LINE などのアプリ内ブラウザから「Safari で開く」ときや、ブックマークも同じ
  function keepKeyInUrl(key) {
    const hash = location.hash.replace(/[#&]k=[A-Za-z0-9_-]+/, '').replace(/^#&/, '#');
    const want = location.pathname + (key ? `?k=${key}` : '') + (hash === '#' ? '' : hash);
    if (want !== location.pathname + location.search + location.hash) history.replaceState(null, '', want);
  }
  const standalone = !!((window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone);

  function uid() {
    if (crypto.randomUUID) return crypto.randomUUID();
    return 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2);
  }
  function today(d) {
    const t = d ? new Date(d) : new Date();
    const z = (n) => String(n).padStart(2, '0');
    return `${t.getFullYear()}-${z(t.getMonth() + 1)}-${z(t.getDate())}`;
  }
  function blank() {
    return {
      v: 1, created: new Date().toISOString(), updated: null,
      profile: { name: '' },
      settings: { tts: true, sound: true },
      opened: {},        // 開いた回 {1: true}
      skills: {},        // {skill: {level, hist: [1,0,...]}}
      items: {},         // {itemId: {box, due, seen, ok, last}}
      days: {},          // {'2026-12-13': {n, ok, ms}}
      stars: {},         // {1: '2026-12-13'}
      explained: {},     // {'1-0': 'ok'|'mid'|'not'}
      tests: [],         // [{form, ts, score, total, byLesson}]
      video: {}          // {1: 最大の再生割合 0-100}
    };
  }
  function readJSON(k, dflt) {
    try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : dflt; } catch (e) { return dflt; }
  }
  function writeJSON(k, v) {
    try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; }
  }

  // 新しい形式の鍵（sb_publishable_…）は apikey の見出しだけで送る（JWT ではないので Authorization に載せない）。
  // 古い形式の anon キー（eyJ… の JWT）なら Authorization にも載せる
  function authHeaders() {
    const h = { 'Content-Type': 'application/json', apikey: cfg.anonKey };
    if (/^eyJ/.test(cfg.anonKey)) h.Authorization = `Bearer ${cfg.anonKey}`;
    return h;
  }

  // 学ぶ人の鍵が使えない（作り直された・まちがい）。本物の Supabase は P0002 を HTTP 500 で返すので、番号でなく code で見る
  const badKey = (e) => e && (e.code === 'P0002' || e.status === 404);

  async function rpc(name, args, opts) {
    const res = await fetch(`${cfg.supabaseUrl.replace(/\/$/, '')}/rest/v1/rpc/${name}`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify(args || {}),
      keepalive: !!(opts && opts.keepalive)
    });
    if (!res.ok) {
      let msg = res.status + '';
      let code = '';
      try { const j = await res.json(); msg = j.message || j.hint || msg; code = j.code || ''; } catch (e) { /* 本文なし */ }
      const err = new Error(msg); err.status = res.status; err.code = code; throw err;
    }
    const txt = await res.text();
    return txt ? JSON.parse(txt) : null;
  }

  const Store = {
    remoteReady,
    standalone,   // ホーム画面のアイコンから開いている
    mode: 'local',
    key: null,
    state: null,
    nickname: '',
    online: false,
    keyInvalid: false,
    lastError: '',
    sessionId: uid(),
    _saveTimer: null,
    _flushTimer: null,
    _flushing: false,

    async init() {
      // 学ぶ人の鍵は URL の #k=… か ?k=… で渡し、端末に覚える。URL には ?k= の形で残す（keepKeyInUrl）
      const m = (location.hash + '&' + location.search).match(/[#?&]k=([A-Za-z0-9_-]{20,80})/);
      if (m) localStorage.setItem(LS_KEY, m[1]);
      this.key = localStorage.getItem(LS_KEY);
      keepKeyInUrl(this.key);
      this.state = Object.assign(blank(), readJSON(LS_STATE, {}));
      this.mode = remoteReady && this.key ? 'remote' : 'local';
      if (this.mode === 'remote') {
        try {
          const r = await rpc('eb_hello', { p_key: this.key });
          this.online = true;
          this.nickname = r.nickname || '';
          if (!this.state.profile.name && r.nickname) { this.state.profile.name = r.nickname; writeJSON(LS_STATE, this.state); }
          if (r.unlocked) this.state.unlockedByAdmin = r.unlocked;
          const srv = r.state || {};
          // 新しい方を採る（別の端末で進めた分を取りこむ）
          if (srv.updated && (!this.state.updated || srv.updated > this.state.updated)) {
            this.state = Object.assign(blank(), srv);
            writeJSON(LS_STATE, this.state);
          }
        } catch (e) {
          this.lastError = e.message;
          if (badKey(e)) this.dropKey();
          else if (e.status === 400) this.mode = 'local';
        }
      }
      window.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') this.flush(true); });
      window.addEventListener('pagehide', () => this.flush(true));
      this._flushTimer = setInterval(() => this.flush(false), 20000);
      return this;
    },

    save() {
      this.state.updated = new Date().toISOString();
      writeJSON(LS_STATE, this.state);
      if (this.mode !== 'remote') return;
      clearTimeout(this._saveTimer);
      this._saveTimer = setTimeout(() => this.pushState(false), 3000);
    },
    async pushState(keepalive) {
      if (this.mode !== 'remote') return;
      try {
        await rpc('eb_put_state', { p_key: this.key, p_state: this.state }, { keepalive });
        this.online = true;
      } catch (e) { this.lastError = e.message; this.online = false; if (badKey(e)) this.dropKey(); }
    },

    // 鍵が使えないとわかったら、端末の中だけの記録に切りかえる（記録は消さない。新しい QR を読めばまとめて送る）
    dropKey() { this.mode = 'local'; this.online = false; this.keyInvalid = true; },

    // 行動の記録。type は短い英語の名前、data は小さな物だけ
    log(type, data) {
      const q = readJSON(LS_QUEUE, []);
      q.push({ cid: uid(), ts: new Date().toISOString(), type, data: Object.assign({ sid: this.sessionId }, data || {}) });
      while (q.length > MAX_QUEUE) q.shift();
      writeJSON(LS_QUEUE, q);
      if (this.mode === 'remote' && q.length >= 25) this.flush(false);
    },
    queue() { return readJSON(LS_QUEUE, []); },

    async flush(keepalive) {
      if (this.mode !== 'remote' || this._flushing) return;
      const q = readJSON(LS_QUEUE, []);
      if (!q.length) { if (keepalive) this.pushState(true); return; }
      this._flushing = true;
      const batch = q.slice(0, keepalive ? 40 : 200);
      try {
        await rpc('eb_log', { p_key: this.key, p_events: batch }, { keepalive });
        const sent = new Set(batch.map((e) => e.cid));
        writeJSON(LS_QUEUE, readJSON(LS_QUEUE, []).filter((e) => !sent.has(e.cid)));
        this.online = true;
        if (keepalive) this.pushState(true);
      } catch (e) { this.lastError = e.message; this.online = false; if (badKey(e)) this.dropKey(); }
      this._flushing = false;
    },

    async remoteItems() {
      if (this.mode !== 'remote') return [];
      try { return (await rpc('eb_items_active', { p_key: this.key })) || []; } catch (e) { return []; }
    },

    exportAll() {
      return { exported: new Date().toISOString(), mode: this.mode, state: this.state, events: readJSON(LS_QUEUE, []) };
    },
    resetLocal() {
      localStorage.removeItem(LS_STATE); localStorage.removeItem(LS_QUEUE);
      this.state = blank();
    },
    forgetKey() { localStorage.removeItem(LS_KEY); this.key = null; this.mode = 'local'; keepKeyInUrl(null); },
    today, uid, rpc
  };

  window.Store = Store;
})();
