// 管理の画面（教える人・保護者用）。学ぶ人の記録を見る・学ぶ人を作る・AI の問題を採る
(function () {
  'use strict';
  const { esc } = Items;
  const $app = document.getElementById('app');
  const cfg = window.EB_CONFIG || {};
  const remote = !!(cfg.supabaseUrl && cfg.anonKey);
  const SS_ADMIN = 'eb_admin_key';
  let LESSONS = [];
  const LABEL = {
    app_open: 'アプリを開いた', view: '画面', lesson_open: '回のページ', video_play: '動画を再生', video_progress: '動画の進み',
    explain_reveal: '説明を書いた', self_rate: '説明の自己評価', session_start: '練習を始めた', answer: '答えた', hint: 'ヒント',
    level_change: 'レベルが変わった', session_end: '練習を終えた', test_end: 'チェックテスト', star: '合格⭐', tts: '読み上げ', export: '書き出し', profile: '名前',
    paper_upload: '紙の写真を送った', paper_graded: '紙のまるつけ'
  };
  const SHEET = { diagA: '紙のチェック A', diagB: '紙のチェック B', p1: '第1回 練習プリント', p2: '第2回 練習プリント', p3: '第3回 練習プリント', p4: '第4回 練習プリント', p5: '第5回 練習プリント', p6: '第6回 練習プリント' };
  const MARK = { correct: '⭕', wrong: '❌', blank: '空らん', unclear: '読めず' };
  const UPST = { new: 'まるつけ待ち', graded: 'まるつけ済み', failed: '本人に返した' };
  // 問題の文。紙の問題（paper-<sheet>-<番号>）は本文が手元に無いので、どの紙の何番かで示す
  function itemLabel(id) {
    const it = Engine.bank[id];
    if (it) return Items.fullSentence(it);
    const m = /^paper-(\w+)-(\d+)$/.exec(id || '');
    return m ? `${SHEET[m[1]] || m[1]} ${m[2]}番` : id;
  }
  const RATE = { ok: '😊 言えた', mid: '🙂 だいたい', not: '🤔 まだ' };
  const pct = (a, b) => (b ? Math.round(a / b * 100) + '%' : '—');
  const dt = (s) => (s ? new Date(s).toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');
  const admin = () => sessionStorage.getItem(SS_ADMIN) || '';
  const rpc = (name, args) => Store.rpc(name, Object.assign({ p_admin: admin() }, args || {}));

  function evText(e) {
    const d = e.data || {};
    switch (e.type) {
      case 'answer': {
        const it = Engine.bank[d.item];
        return `${d.correct ? '<span class="ok-t">⭕</span>' : d.solved ? '△' : '<span class="ng-t">❌</span>'} ${esc(d.item)} ${it ? '— ' + esc(Items.fullSentence(it)) : ''} <span class="muted">（${esc(d.mode)}・${Math.round((d.ms || 0) / 1000)}秒・答え「${esc(d.resp)}」）</span>`;
      }
      case 'view': return esc(d.path);
      case 'lesson_open': case 'video_play': return `第${esc(d.lesson)}回`;
      case 'video_progress': return `第${esc(d.lesson)}回 ${esc(d.pct)}%`;
      case 'explain_reveal': return `第${esc(d.lesson)}回 問${(+d.q || 0) + 1}：「${esc(d.text || '（書かずに見た）')}」`;
      case 'self_rate': return `第${esc(d.lesson)}回 問${(+d.q || 0) + 1}：${esc(RATE[d.rate] || d.rate)}`;
      case 'session_start': return `${esc(d.kind)} ${d.lesson ? '第' + esc(d.lesson) + '回' : esc(d.form || '')}（${esc(d.n)}問）`;
      case 'session_end': return `${esc(d.kind)} ${esc(d.correct)}/${esc(d.n)}・${Math.round((d.ms || 0) / 60000)}分${d.quit ? '・とちゅうでやめた' : ''}`;
      case 'level_change': return `${esc((Engine.skillById[d.skill] || {}).name || d.skill)} ★${esc(d.from)}→★${esc(d.to)}`;
      case 'test_end': return `チェック ${esc(d.form)}：${esc(d.score)}/${esc(d.total)}`;
      case 'star': return `第${esc(d.lesson)}回 ${esc(d.score)}/${esc(d.total)}`;
      case 'app_open': return `${esc(d.mode)}・問題 ${esc(d.items)}・幅 ${esc(d.w)}`;
      case 'paper_upload': return `${esc(SHEET[d.sheet] || d.sheet)} ${esc(d.pages)}枚${d.error ? '・<span class="ng-t">送れなかった ' + esc(d.error) + '</span>' : ''}`;
      case 'paper_graded': return `${esc(SHEET[d.sheet] || d.sheet)}：${esc(d.summary || '')}`;
      default: return esc(JSON.stringify(d).slice(0, 120));
    }
  }

  // 紙のプリント：本人が送った写真の状態と、AI のまるつけ（まちがえた番号と見立て）
  function paperHTML(d) {
    const graded = (d.events || []).filter((e) => e.type === 'paper_graded');
    const ups = d.uploads || [];
    if (!graded.length && !ups.length) return '';
    return `<div class="card"><h3>紙のプリント（写真のまるつけ）</h3>
      ${graded.map((e) => { const x = e.data || {}; const bad = (x.items || []).filter((i) => i.mark !== 'correct');
        return `<div style="margin:6px 0 10px"><b>${esc(SHEET[x.sheet] || x.sheet)}</b> <span class="muted small">${dt(e.ts)}</span><div class="small">${esc(x.summary || '')}</div>
          ${bad.length && bad.every((i) => i.mark === 'blank') ? '<div class="small muted">ぜんぶ空らん（解く前の紙かもしれない）</div>' : bad.length ? `<table class="t small">${bad.map((i) => `<tr><td style="white-space:nowrap">${esc(i.no)}番</td><td style="white-space:nowrap">${esc(MARK[i.mark] || i.mark)}</td><td>${esc(i.note || '')}</td></tr>`).join('')}</table>` : '<div class="small ok-t">ぜんぶ ⭕</div>'}</div>`; }).join('')}
      ${ups.length ? `<h3 style="margin-top:8px">送られた写真</h3><table class="t small"><tr><th>日</th><th>紙</th><th>状態</th></tr>${ups.map((u) => `<tr><td>${dt(u.created_at)}</td><td>${esc(SHEET[u.sheet] || u.sheet)}${u.page > 1 ? ' (' + esc(u.page) + ')' : ''}</td><td>${esc(UPST[u.status] || u.status)}${u.note ? '：' + esc(u.note) : ''}</td></tr>`).join('')}</table>
        <p class="muted small">写真はまるつけが済んだら消えます（Mac mini が 1 日 4 回・最後の写真から 20 分たった分をまるつけ）。</p>` : ''}
    </div>`;
  }

  // 一人分の記録（Supabase でもローカルでも同じ形にして描く）
  function learnerHTML(d) {
    const s = d.state || {};
    const days = s.days || {};
    const dkeys = Object.keys(days).sort();
    const skillAgg = {};
    (d.skills || []).forEach((x) => { skillAgg[x.skill] = x; });
    const explains = (d.events || []).filter((e) => e.type === 'explain_reveal' || e.type === 'self_rate');
    const lastWeek = dkeys.slice(-14);
    return `
      <div class="grid2">
        <div class="card"><h3>この2週間</h3><table class="t"><tr><th>日</th><th>問題</th><th>1回目で正解</th><th>分</th></tr>
          ${lastWeek.map((k) => `<tr><td>${esc(k)}</td><td>${days[k].n}</td><td>${pct(days[k].ok, days[k].n)}</td><td>${Math.round((days[k].ms || 0) / 60000)}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">まだありません</td></tr>'}
        </table></div>
        <div class="card"><h3>チェックテスト</h3><table class="t"><tr><th>日</th><th>形</th><th>点</th><th>回ごと</th></tr>
          ${(d.tests || []).map((t) => `<tr><td>${dt(t.ts)}</td><td>${esc(t.form)}</td><td>${t.score}/${t.total}</td><td class="small">${Object.keys(t.by_lesson || t.byLesson || {}).map((l) => { const b = (t.by_lesson || t.byLesson)[l]; return `第${esc(l)}回 ${b.ok}/${b.n}`; }).join('　')}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">まだありません</td></tr>'}
        </table>
        <h3 style="margin-top:12px">合格（⭐）</h3><div>${[1, 2, 3, 4, 5, 6].map((n) => `<span class="pill">第${n}回 ${(s.stars || {})[n] ? '⭐ ' + esc(s.stars[n]) : '—'}</span>`).join('')}</div>
        <h3 style="margin-top:12px">動画</h3><div>${[1, 2, 3, 4, 5, 6].map((n) => `<span class="pill">第${n}回 ${(s.video || {})[n] ? esc(s.video[n]) + '%' : '—'}</span>`).join('')}</div>
        </div>
      </div>
      <div class="card"><h3>技能ごと（★＝いまのレベル・正答率は1回目で正解の割合）</h3><table class="t"><tr><th>回</th><th>技能</th><th>レベル</th><th>答えた数</th><th>正答率</th><th>直近7日</th></tr>
        ${Engine.skills.map((k) => { const a = skillAgg[k.id]; const ss = (s.skills || {})[k.id]; return `<tr><td>${k.lesson}</td><td>${esc(k.name)}</td><td>${ss ? '★'.repeat(ss.level) : '—'}</td><td>${a ? a.n : 0}</td><td>${a ? pct(a.ok, a.n) : '—'}</td><td>${a && a.n7 ? pct(a.ok7, a.n7) + `（${a.n7}）` : '—'}</td></tr>`; }).join('')}
      </table></div>
      <div class="grid2">
        <div class="card"><h3>よくまちがえる問題</h3>${(d.missed || []).slice(0, 15).map((m) => { return `<div class="small" style="margin:4px 0">❌×${m.wrong} <b>${esc(itemLabel(m.item_id))}</b><br><span class="muted">${esc((Engine.skillById[m.skill] || {}).name || m.skill)}</span></div>`; }).join('') || '<p class="muted">まだありません</p>'}</div>
        <div class="card"><h3>説明してみよう（本人が書いたこと）</h3>${explains.map((e) => `<div class="small" style="margin:4px 0">${dt(e.ts)}　${evText(e)}</div>`).join('') || '<p class="muted">まだありません</p>'}</div>
      </div>
      ${paperHTML(d)}
      <div class="card"><h3>行動の記録（新しい順・最大400件）</h3>
        ${(d.events || []).map((e) => `<div class="ev"><span class="muted">${dt(e.ts)}</span><span class="ty">${esc(LABEL[e.type] || e.type)}</span><span>${evText(e)}</span></div>`).join('') || '<p class="muted">まだありません</p>'}
      </div>`;
  }

  function fromLocal(state, events) {
    const ans = events.filter((e) => e.type === 'answer');
    const now = Date.now();
    const sk = {};
    const miss = {};
    ans.forEach((e) => {
      const d = e.data; const a = sk[d.skill] || (sk[d.skill] = { skill: d.skill, n: 0, ok: 0, n7: 0, ok7: 0 });
      a.n++; if (d.correct) a.ok++;
      if (now - new Date(e.ts) < 7 * 86400000) { a.n7++; if (d.correct) a.ok7++; }
      if (!d.correct) { const m = miss[d.item] || (miss[d.item] = { item_id: d.item, skill: d.skill, wrong: 0 }); m.wrong++; }
    });
    return {
      state, skills: Object.values(sk), missed: Object.values(miss).sort((a, b) => b.wrong - a.wrong),
      tests: (state.tests || []), events: events.slice().reverse().slice(0, 400)
    };
  }

  function localView() {
    let state = {}; let events = [];
    try { state = JSON.parse(localStorage.getItem('eb_state_v1') || '{}'); events = JSON.parse(localStorage.getItem('eb_queue_v1') || '[]'); } catch (e) { /* 空 */ }
    $app.innerHTML = `
      <div class="top"><h1>管理（ローカルモード）</h1></div>
      <div class="card"><p>記録を送る先（Supabase）がまだ設定されていません。この画面では、<b>この端末</b>で練習した記録か、本人の端末で「記録をファイルに書き出す」で作ったファイルを読みこんで見られます。</p>
        <label class="btn sub" style="text-align:center">書き出したファイルを読みこむ<input type="file" id="file" accept="application/json" class="hidden"></label></div>
      <div id="who" class="muted"></div>
      <div id="body"></div>`;
    const show = (st, ev, label) => {
      document.getElementById('who').textContent = label + `（${(st.profile || {}).name || '名前なし'}・記録 ${ev.length} 件）`;
      document.getElementById('body').innerHTML = learnerHTML(fromLocal(st, ev));
    };
    show(state, events, 'この端末の記録');
    document.getElementById('file').addEventListener('change', async (e) => {
      const f = e.target.files[0]; if (!f) return;
      try { const j = JSON.parse(await f.text()); show(j.state || {}, j.events || [], `ファイル ${f.name}`); } catch (err) { alert('読みこめませんでした: ' + err.message); }
    });
  }

  function loginView(msg) {
    $app.innerHTML = `
      <div class="top"><h1>管理</h1></div>
      <div class="card"><p>管理の鍵を入れてください（この画面を閉じると忘れます）。</p>
        <input class="ans" id="ak" type="password" autocomplete="off" placeholder="管理の鍵" style="font-family:monospace">
        <button class="btn" id="go">ひらく</button>
        ${msg ? `<p class="ng-t small">${esc(msg)}</p>` : ''}</div>`;
    const go = async () => {
      sessionStorage.setItem(SS_ADMIN, document.getElementById('ak').value.trim());
      try { await rpc('eb_admin_check'); overview(); } catch (e) { sessionStorage.removeItem(SS_ADMIN); loginView('鍵がちがうか、つながりません（' + e.message + '）'); }
    };
    document.getElementById('go').addEventListener('click', go);
    document.getElementById('ak').addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
  }

  function learnUrl(key) {
    const base = location.href.replace(/admin\.html.*$/, '').replace(/#.*$/, '');
    return `${base}#k=${key}`;
  }
  function qrSvg(text) {
    const q = qrcode(0, 'M'); q.addData(text); q.make();
    return q.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
  }
  function keyCard(name, key) {
    const u = learnUrl(key);
    return `<div class="card" id="keycard"><h3>${esc(name)} さんの入り口（この画面でしか出ません）</h3>
      <div class="row" style="align-items:center"><div class="qr" style="flex:0 0 190px">${qrSvg(u)}</div>
      <div><div class="url">${esc(u)}</div><button class="btn inline sub" id="copy">URL をコピー</button><button class="btn inline ghost" onclick="window.print()">印刷</button>
      <p class="muted small">本人のスマホのカメラでこの QR を読むと、記録がこの人につながります（1回読めば、その端末は覚えます）。URL は鍵と同じなので、本人と保護者の方以外に渡さないでください。なくしたら「鍵を作り直す」で古い鍵は使えなくなります。</p></div></div></div>`;
  }

  async function overview() {
    let list = [];
    try { list = await rpc('eb_admin_overview'); } catch (e) { return loginView(e.message); }
    $app.innerHTML = `
      <div class="top"><h1>管理</h1><button class="btn inline ghost" id="items">AI の問題</button><button class="btn inline ghost" id="logout">閉じる</button></div>
      <div id="newkey"></div>
      <div class="card"><h3>学ぶ人</h3><table class="t"><tr><th>ニックネーム</th><th>最後に開いた</th><th>答えた数</th><th>正答率</th><th>直近7日</th><th>⭐</th><th>テスト</th><th></th></tr>
        ${list.map((l) => `<tr><td><b>${esc(l.nickname)}</b></td><td>${dt(l.last_seen)}</td><td>${l.answers}</td><td>${pct(l.correct, l.answers)}</td><td>${l.answers_7d}問・${pct(l.correct_7d, l.answers_7d)}</td>
          <td>${Object.keys(l.stars || {}).length}/6</td><td>${(l.tests || []).map((t) => `${esc(t.form)} ${t.score}/${t.total}`).join('<br>') || '—'}</td>
          <td><button class="btn inline" data-open="${esc(l.id)}">くわしく</button><button class="btn inline ghost" data-reset="${esc(l.id)}" data-name="${esc(l.nickname)}">鍵を作り直す</button></td></tr>`).join('') || '<tr><td colspan="8" class="muted">まだいません</td></tr>'}
      </table>
      <div class="row" style="margin-top:10px"><input class="ans" id="nn" maxlength="20" placeholder="ニックネーム（本名でなくてよい）" style="font-family:var(--font)"><button class="btn" id="add" style="flex:0 0 140px;margin:0">学ぶ人を作る</button></div></div>`;
    document.getElementById('logout').addEventListener('click', () => { sessionStorage.removeItem(SS_ADMIN); loginView(); });
    document.getElementById('items').addEventListener('click', itemsView);
    document.getElementById('add').addEventListener('click', async () => {
      const n = document.getElementById('nn').value.trim(); if (!n) return;
      const r = await rpc('eb_admin_create_learner', { p_nickname: n });
      await overview();
      document.getElementById('newkey').innerHTML = keyCard(n, r.key);
      bindCopy(r.key);
    });
    $app.querySelectorAll('[data-open]').forEach((b) => b.addEventListener('click', () => detail(b.dataset.open)));
    $app.querySelectorAll('[data-reset]').forEach((b) => b.addEventListener('click', async () => {
      if (!confirm(`${b.dataset.name} さんの鍵を作り直しますか？ 今の QR・URL は使えなくなります（記録は消えません）。`)) return;
      const r = await rpc('eb_admin_reset_key', { p_id: b.dataset.reset });
      document.getElementById('newkey').innerHTML = keyCard(b.dataset.name, r.key);
      bindCopy(r.key);
    }));
  }
  function bindCopy(key) {
    const b = document.getElementById('copy');
    if (b) b.addEventListener('click', async () => { try { await navigator.clipboard.writeText(learnUrl(key)); b.textContent = 'コピーしました'; } catch (e) { b.textContent = 'コピーできません'; } });
  }

  async function detail(id) {
    const d = await rpc('eb_admin_learner', { p_id: id });
    $app.innerHTML = `<div class="top"><button class="back" id="back">‹</button><h1>${esc(d.learner.nickname)} さんの記録</h1><span class="muted small">最後に開いた ${dt(d.learner.last_seen)}</span></div>${learnerHTML(d)}`;
    document.getElementById('back').addEventListener('click', overview);
  }

  async function itemsView() {
    const status = sessionStorage.getItem('eb_item_status') || 'pending';
    const list = await rpc('eb_admin_items', { p_status: status });
    $app.innerHTML = `<div class="top"><button class="back" id="back">‹</button><h1>AI が作った問題</h1></div>
      <div class="row">${['pending', 'active', 'rejected'].map((s) => `<button class="btn ${s === status ? '' : 'ghost'}" data-st="${s}">${{ pending: '確認待ち', active: '採用', rejected: '不採用' }[s]}</button>`).join('')}</div>
      <p class="muted small">確認待ちの問題は、本人には出ません。答えが1つに決まるか・英語が自然か・その回の範囲かを見て「採用」を押してください。</p>
      ${list.map((x) => { const it = Object.assign({}, x.body, { id: x.id, skill: x.skill, level: x.level }); return `<div class="item-card">
        <div class="muted small">${esc(x.id)}・${esc((Engine.skillById[x.skill] || {}).name || x.skill)}・★${x.level}・${esc(x.model || '')}</div>
        <div><b>${esc(it.prompt)}</b> ${it.ja ? `<span class="muted">（${esc(it.ja)}）</span>` : ''}</div>
        <div class="en">${esc(it.sentence || (it.tokens ? it.tokens.join(' / ') : ''))}${it.options ? '　[' + it.options.map(esc).join(' / ') + ']' : ''}</div>
        <div>こたえ：<b class="en">${esc(Items.fullSentence(it))}</b></div>
        <div class="small">${esc(it.explain)}</div>
        ${x.verify ? `<div class="small muted">確かめ：${esc(JSON.stringify(x.verify).slice(0, 300))}</div>` : ''}
        <button class="btn inline" data-rv="active" data-id="${esc(x.id)}">採用</button><button class="btn inline ghost" data-rv="rejected" data-id="${esc(x.id)}">不採用</button></div>`; }).join('') || '<p class="muted">ありません</p>'}`;
    document.getElementById('back').addEventListener('click', overview);
    $app.querySelectorAll('[data-st]').forEach((b) => b.addEventListener('click', () => { sessionStorage.setItem('eb_item_status', b.dataset.st); itemsView(); }));
    $app.querySelectorAll('[data-rv]').forEach((b) => b.addEventListener('click', async () => {
      await rpc('eb_admin_review_item', { p_id: b.dataset.id, p_status: b.dataset.rv });
      b.closest('.item-card').remove();
    }));
  }

  async function boot() {
    const get = async (u) => { const r = await fetch(u, { cache: 'no-cache' }); if (!r.ok) throw new Error(u); return r.json(); };
    const files = ['data/skills.json', 'data/lessons.json', 'data/items_l1-3.json', 'data/items_l4-6.json', 'data/diagnostic.json', 'data/items_ai.json'];
    const got = await Promise.allSettled(files.map(get));
    const val = (i) => (got[i].status === 'fulfilled' ? got[i].value : null);
    LESSONS = (val(1) || {}).lessons || [];
    const diag = val(4);
    const diagItems = diag && diag.forms ? Object.values(diag.forms).flatMap((f) => f.items) : [];
    Engine.load(val(0) || { skills: [] }, [(val(2) || {}).items, (val(3) || {}).items, (val(5) || {}).items, diagItems]);
    if (!remote) return localView();
    if (admin()) return overview();
    loginView();
  }
  boot();
})();
