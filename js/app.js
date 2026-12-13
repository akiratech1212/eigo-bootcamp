// 画面の切りかえと、練習・合格チェック・チェックテストの進め方
(function () {
  'use strict';
  const { esc } = Items;
  const $app = document.getElementById('app');
  const $nav = document.getElementById('nav');
  const DAILY_GOAL = 20; // 1日の目標（10問のセットを2回・説明メモの宿題と同じ）
  let LESSONS = [];
  let DIAG = null;
  let current = null; // 進行中のセット

  function md(s) {
    // カードの記法 → HTML（[s:…] [v:…] [h:…] [o:…] [w:…] [x:…] [ok:…]）
    return esc(s).replace(/&lt;br&gt;/g, '<br>')
      .replace(/\[(s|v|h|o|w):([^\]]+)\]/g, '<span class="b $1">$2</span>')
      .replace(/\[x:([^\]]+)\]/g, '<span class="xw">✕ <s>$1</s></span>')
      .replace(/\[ok:([^\]]+)\]/g, '<span class="oks">$1</span>');
  }
  function toast(msg) {
    let t = document.querySelector('.toast');
    if (!t) { t = document.createElement('div'); t.className = 'toast'; document.body.appendChild(t); }
    t.textContent = msg; t.classList.add('on');
    clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('on'), 1800);
  }
  const st = () => Store.state;
  function openedList() {
    return Object.keys(st().opened).map(Number).filter((n) => n >= 1 && n <= 6).sort((a, b) => a - b);
  }
  function currentLesson() {
    const op = openedList();
    if (!op.length) return 1;
    const notYet = op.find((n) => !st().stars[n]);
    return notYet || op[op.length - 1];
  }
  function todayCount() { const d = st().days[Store.today()]; return d ? d.n : 0; }
  function setNav(on) {
    $nav.innerHTML = [['home', '🏠', 'ホーム'], ['practice', '✏️', '練習'], ['record', '📒', 'きろく']]
      .map(([k, i, l]) => `<button data-nav="${k}" class="${on === k ? 'on' : ''}"><b>${i}</b>${l}</button>`).join('');
    $nav.classList.toggle('hidden', on === null);
  }
  $nav.addEventListener('click', (e) => {
    const b = e.target.closest('[data-nav]'); if (!b) return;
    location.hash = b.dataset.nav === 'home' ? '#/' : b.dataset.nav === 'practice' ? '#/practice' : '#/record';
  });

  // ─── ホーム ───
  function home() {
    setNav('home');
    const s = st();
    const name = s.profile.name;
    const streak = Engine.streak(s);
    const n = todayCount();
    const cl = currentLesson();
    const due = Engine.dueItems(s, openedList().length ? openedList() : [cl]).length;
    const L = LESSONS.find((x) => x.id === cl) || {};
    $app.innerHTML = `
      <div class="top"><h1>英文法ブートキャンプ</h1>${streak ? `<span class="chip fire">🔥 ${streak}日れんぞく</span>` : ''}</div>
      ${name ? '' : `<div class="card"><h2>はじめまして！</h2><p class="muted">アプリの中で呼ぶ名前（ニックネーム）を入れてね。本名でなくてOK。</p>
        <div class="row"><input class="ans" id="nick" maxlength="12" placeholder="ニックネーム" style="font-family:var(--font)"><button class="btn" id="nickgo" style="flex:0 0 96px;margin:0">OK</button></div></div>`}
      ${Store.keyInvalid ? `<div class="card" style="border:2px solid var(--h);background:var(--h-bg)"><h2>🔑 新しい QR を読んでね</h2><p class="small">この端末の「記録を送る鍵」が使えなくなりました。先生からもらった新しい QR をカメラで読むと、また記録が届くようになります。それまでの記録は消えていません。${Store.standalone ? 'ホーム画面のアイコンは一度消して、新しい QR から開いた画面で追加し直してね。' : ''}</p></div>` : ''}
      <div class="card hero">
        <div class="muted">${name ? esc(name) + 'さん、' : ''}きょうの練習</div>
        <h2 style="font-size:1.25rem;margin:2px 0 8px">第${cl}回 ${esc(L.title || '')}</h2>
        <div class="bar"><i style="width:${Math.min(100, n / DAILY_GOAL * 100)}%"></i></div>
        <div class="muted small" style="margin-top:4px">きょう ${n} / ${DAILY_GOAL} 問${n >= DAILY_GOAL ? ' 🎉 目標クリア！' : ''}${due ? `　・ふくしゅう ${due} 問が待ってるよ` : ''}</div>
        ${s.opened[cl]
          ? `<button class="btn light" data-go="#/practice/${cl}">${n ? 'つづきをやる（10問）' : 'はじめる（10問）'}</button>`
          : `<button class="btn light" data-go="#/lesson/${cl}">まず、ポイントを見る（3分）</button>
             <button class="btn light" style="background:transparent;color:#fff;box-shadow:0 0 0 2px #fff inset" data-go="#/practice/${cl}">先に問題をやってみる</button>`}
      </div>
      <h2 style="font-size:1rem;margin:18px 0 8px">6回の地図</h2>
      <div class="map">${LESSONS.map((l) => {
        const lv = Engine.lessonLevel(s, l.id);
        const bars = [1, 2, 3].map((k) => `<i class="${s.opened[l.id] && lv >= k - 0.01 ? 'on' : ''}"></i>`).join('');
        return `<button class="tile" data-go="#/lesson/${l.id}"><span class="no">第${l.id}回</span><span class="st">${s.stars[l.id] ? '⭐' : s.opened[l.id] ? '' : '<span class="muted small">まだ</span>'}</span><span class="tt">${esc(l.title)}</span><span class="lv">${bars}</span></button>`;
      }).join('')}</div>
      <div class="card">
        <h2>アプリのチェックテスト（20問）</h2>
        <p class="muted small">今どれくらいできるかを見るテスト。紙のチェックテストとはちがう問題なので、家で何回やっても大丈夫。とちゅうで答えは出ません。</p>
        <div class="row"><button class="btn sub" data-go="#/test/A">チェック A</button><button class="btn sub" data-go="#/test/B">チェック B</button></div>
        ${s.tests.length ? `<div class="muted small">前回：チェック ${esc(s.tests[s.tests.length - 1].form)} ${s.tests[s.tests.length - 1].score} / ${s.tests[s.tests.length - 1].total}</div>` : ''}
      </div>
      <p class="muted small center">${Store.keyInvalid ? '🔑 新しい QR を読むまで、記録はこの端末に残しています' : Store.mode === 'remote' ? (Store.online ? '☁️ 記録は先生に届いています' : '📴 いまは端末に記録中（つながったら送ります）') : (Store.remoteReady && Store.standalone ? '⚠️ このアイコンは先生とつながっていません。先生の QR を読んで開き直し、その画面からホーム画面に追加し直してね' : '📱 記録はこの端末に保存しています')}</p>`;
    const ng = document.getElementById('nickgo');
    if (ng) ng.addEventListener('click', () => {
      const v = document.getElementById('nick').value.trim().slice(0, 12);
      if (!v) return;
      s.profile.name = v; Store.save(); Store.log('profile', { name_set: true }); home();
    });
  }

  // ─── 学ぶページ ───
  function lesson(n) {
    setNav(null);
    const L = LESSONS.find((x) => x.id === n);
    if (!L) { location.hash = '#/'; return; }
    const s = st();
    const first = !s.opened[n];
    s.opened[n] = true; Store.save();
    Store.log('lesson_open', { lesson: n, first });
    $app.innerHTML = `
      <div class="top"><button class="back" data-go="#/" aria-label="もどる">‹</button><h1>第${n}回 ${esc(L.title)}</h1></div>
      <div class="goal">🎯 ${esc(L.goal)}</div>
      <div class="legend">色の約束　${md('[s:主語] [v:動詞]' + (n >= 3 ? ' [h:助っ人]' : '') + (n >= 5 ? ' [w:疑問詞]' : '') + ' [o:のこり]')}</div>
      <div class="card" id="vcard"><h3>📺 動画で見る</h3>
        <video id="vid" controls playsinline preload="metadata" src="${esc(L.video)}"></video>
        <div class="muted small" id="vnote">先にポイントを見て、あとで動画で復習してもOK。</div></div>
      ${L.cards.map((c, i) => `<div class="card kc"><h3>${i + 1}. ${esc(c.t)}</h3><div class="body">${md(c.b)}</div></div>`).join('')}
      <div class="card"><h2>🗣 説明してみよう</h2>
        <p class="muted small">自分のことばで書いてみよう（声に出して言うだけでもOK）。そのあと、おてほんとくらべよう。</p>
        ${L.explain.map((e, i) => `<div class="card" style="box-shadow:none;background:#f8fafc;margin:8px 0" data-ex="${i}">
          <div class="explain-q">${i + 1}. ${esc(e.q)}</div>
          <textarea placeholder="ここに書く（書かなくてもOK）"></textarea>
          <button class="btn ghost" data-reveal="${i}">おてほんを見る</button>
          <div class="model hidden">${esc(e.a)}</div>
          <div class="rate hidden">${[['ok', '😊 言えた'], ['mid', '🙂 だいたい'], ['not', '🤔 まだ']].map(([k, l]) => `<button data-rate="${k}" class="${s.explained[n + '-' + i] === k ? 'on' : ''}">${l}</button>`).join('')}</div>
        </div>`).join('')}
      </div>
      <button class="btn" data-go="#/practice/${n}">この回の練習（10問）</button>
      <button class="btn sub" data-go="#/check/${n}">合格チェック（8問・7問で⭐）</button>`;
    watchVideo(document.getElementById('vid'), n, document.getElementById('vcard'));
    $app.querySelectorAll('[data-ex]').forEach((box) => {
      const i = +box.dataset.ex;
      box.querySelector('[data-reveal]').addEventListener('click', (e) => {
        const txt = box.querySelector('textarea').value.trim();
        box.querySelector('.model').classList.remove('hidden');
        box.querySelector('.rate').classList.remove('hidden');
        e.target.classList.add('hidden');
        Store.log('explain_reveal', { lesson: n, q: i, wrote: txt.length, text: txt.slice(0, 300) });
      });
      box.querySelectorAll('[data-rate]').forEach((b) => b.addEventListener('click', () => {
        box.querySelectorAll('[data-rate]').forEach((x) => x.classList.remove('on'));
        b.classList.add('on');
        s.explained[n + '-' + i] = b.dataset.rate; Store.save();
        Store.log('self_rate', { lesson: n, q: i, rate: b.dataset.rate });
        toast(b.dataset.rate === 'not' ? 'OK！ 動画とカードでもう一度見てみよう' : 'いいね！ 説明できると忘れにくくなるよ');
      }));
    });
  }

  // 動画の再生を記録する（再生・25%ごと・最後まで）
  function watchVideo(vid, n, card) {
    const s = st();
    const marks = new Set();
    vid.addEventListener('error', () => { card.innerHTML = '<h3>📺 動画</h3><p class="muted small">この動画は準備中です。</p>'; });
    vid.addEventListener('play', () => Store.log('video_play', { lesson: n, at: Math.round(vid.currentTime) }));
    vid.addEventListener('timeupdate', () => {
      if (!vid.duration) return;
      const p = Math.floor(vid.currentTime / vid.duration * 4) * 25;
      if (p > 0 && !marks.has(p)) {
        marks.add(p); Store.log('video_progress', { lesson: n, pct: p });
        if (p > (s.video[n] || 0)) { s.video[n] = p; Store.save(); }
      }
    });
    vid.addEventListener('ended', () => { Store.log('video_progress', { lesson: n, pct: 100 }); s.video[n] = 100; Store.save(); });
  }

  // ─── 動画だけのページ（紙のまとめの QR から来る。7＝総まとめ） ───
  function video(n) {
    setNav(null);
    const L = LESSONS.find((x) => x.id === n);
    const title = n === 7 ? '総まとめ' : L ? `第${n}回 ${L.title}` : '';
    if (!title) { location.hash = '#/'; return; }
    Store.log('video_open', { lesson: n });
    $app.innerHTML = `
      <div class="top"><button class="back" data-go="#/" aria-label="もどる">‹</button><h1>📺 ${esc(title)}</h1></div>
      <div class="card" id="vcard"><video id="vid" controls playsinline preload="metadata" src="media/lesson${n}.mp4"></video>
        <p class="muted small">見おわったら、ノートの「説明してみよう」を声に出して言ってみよう。</p></div>
      ${n <= 6 ? `<button class="btn" data-go="#/lesson/${n}">ポイントと「説明してみよう」</button>
      <button class="btn sub" data-go="#/practice/${n}">この回の練習（10問）</button>` : `<button class="btn sub" data-go="#/test/B">チェックテストに挑戦</button>`}
      <button class="btn ghost" data-go="#/">ホームへ</button>`;
    watchVideo(document.getElementById('vid'), n, document.getElementById('vcard'));
  }

  // ─── 練習・合格チェック・テストの進め方 ───
  function startSet(kind, list, opts) {
    setNav(null);
    if (!list.length) { $app.innerHTML = '<div class="card">問題がまだありません。</div>'; return; }
    current = { kind, list, idx: 0, res: [], t0: Date.now(), requeued: new Set(), lesson: opts.lesson, form: opts.form, changes: [] };
    Store.log('session_start', { kind, lesson: opts.lesson || null, form: opts.form || null, n: list.length });
    showItem();
  }
  function itemOf(x) { return x.item || Engine.bank[x.id]; }
  function showItem() {
    const c = current;
    const x = c.list[c.idx];
    const item = itemOf(x);
    const mode = c.kind === 'practice' ? 'practice' : c.kind === 'check' ? 'check' : 'test';
    const total = c.list.length;
    $app.innerHTML = `
      <div class="qhead"><button class="quit" aria-label="やめる">✕</button><div class="bar"><i style="width:${c.idx / total * 100}%"></i></div><span class="muted small">${c.idx + 1}/${total}</span></div>
      ${x.why === 'review' ? '<div class="chip" style="margin-bottom:6px">🔁 ふくしゅう</div>' : x.why === 'again' ? '<div class="chip" style="margin-bottom:6px">🔁 もう一度</div>' : ''}
      <div id="q"></div>
      <button class="btn hidden" id="next">つぎへ</button>`;
    $app.querySelector('.quit').addEventListener('click', () => {
      if (confirm('ここでやめる？（ここまでの記録は残ります）')) endSet(true);
    });
    const nextBtn = document.getElementById('next');
    Items.render(document.getElementById('q'), item, {
      mode,
      onHint: () => Store.log('hint', { item: item.id, skill: item.skill }),
      onAnswer: (r) => {
        const rec = { id: item.id, skill: item.skill, level: item.level, ...r };
        c.res.push(rec);
        let change = 0, from = 0;
        if (c.kind !== 'test') {
          from = Engine.skillState(st(), item.skill).level;
          change = Engine.record(st(), item, { ...r, mode }).change;
          if (change) c.changes.push({ skill: item.skill, from, to: from + change });
        } else {
          const d = st().days[Store.today()] || (st().days[Store.today()] = { n: 0, ok: 0, ms: 0 });
          d.n += 1; if (r.correct) d.ok += 1; d.ms += Math.min(r.ms, 180000);
        }
        Store.save();
        Store.log('answer', { item: item.id, skill: item.skill, level: item.level, type: item.type, mode, why: x.why, correct: r.correct, solved: r.solved, tries: r.tries, hinted: r.hinted, ms: r.ms, resp: r.response, form: c.form || null });
        if (change) Store.log('level_change', { skill: item.skill, from, to: from + change });
        // 練習でまちがえた問題は、3 問あとにもう一度（1 回だけ）
        if (c.kind === 'practice' && !r.correct && !c.requeued.has(item.id)) {
          c.requeued.add(item.id);
          c.list.splice(Math.min(c.idx + 4, c.list.length), 0, { id: item.id, why: 'again' });
        }
        if (c.kind === 'test') { setTimeout(next, 250); return; }
        nextBtn.classList.remove('hidden');
        nextBtn.textContent = c.idx + 1 >= c.list.length ? '結果を見る' : 'つぎへ';
        nextBtn.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    });
    nextBtn.addEventListener('click', next);
  }
  function next() {
    current.idx += 1;
    if (current.idx >= current.list.length) endSet(false); else showItem();
  }
  function endSet(quit) {
    const c = current;
    const ms = Date.now() - c.t0;
    const firstTry = c.res.filter((r) => r.correct).length;
    Store.log('session_end', { kind: c.kind, lesson: c.lesson || null, form: c.form || null, n: c.res.length, correct: firstTry, ms, quit });
    Store.flush(false);
    if (quit && !c.res.length) { location.hash = '#/'; return; }
    if (c.kind === 'test') return testResult(c);
    if (c.kind === 'check') return checkResult(c);
    practiceResult(c);
  }

  function practiceResult(c) {
    setNav('practice');
    const uniq = c.res.filter((r, i, a) => a.findIndex((x) => x.id === r.id) === i);
    const ok = uniq.filter((r) => r.correct).length;
    const n = todayCount();
    const ups = c.changes.filter((x) => x.to > x.from);
    const weak = {};
    uniq.filter((r) => !r.correct).forEach((r) => { weak[r.skill] = (weak[r.skill] || 0) + 1; });
    $app.innerHTML = `
      <div class="card center pop">
        <div class="muted">${c.lesson ? `第${c.lesson}回の練習` : '練習'}</div>
        <div class="big">${ok} / ${uniq.length}</div>
        <div class="muted">1回目でせいかい</div>
        ${ups.length ? `<div style="margin-top:8px">${ups.map((u) => `🎉 <b>${esc(Engine.skillById[u.skill].name)}</b> がレベル ${'★'.repeat(u.to)} に上がった！`).join('<br>')}</div>` : ''}
      </div>
      ${Object.keys(weak).length ? `<div class="card"><h3>もう少しのところ</h3>${Object.keys(weak).map((k) => `<div>・${esc(Engine.skillById[k].name)}<div class="muted small">${esc(Engine.skillById[k].hint || '')}</div></div>`).join('')}
        <p class="muted small">まちがえた問題は、明日のふくしゅうにも出てきます。</p></div>` : ''}
      <div class="card"><div class="muted small">きょう ${n} / ${DAILY_GOAL} 問</div><div class="bar"><i style="width:${Math.min(100, n / DAILY_GOAL * 100)}%"></i></div></div>
      <button class="btn" data-go="#/practice/${c.lesson || currentLesson()}?again=${Date.now()}">もう1セット</button>
      ${c.lesson ? `<button class="btn sub" data-go="#/check/${c.lesson}">合格チェックに挑戦</button>` : ''}
      <button class="btn ghost" data-go="#/">ホームへ</button>`;
  }

  function checkResult(c) {
    setNav(null);
    const ok = c.res.filter((r) => r.correct).length;
    const total = c.list.length;
    const pass = c.res.length >= total && ok >= Math.ceil(total * 7 / 8);
    const s = st();
    if (pass && !s.stars[c.lesson]) { s.stars[c.lesson] = Store.today(); Store.save(); Store.log('star', { lesson: c.lesson, score: ok, total }); }
    const missed = c.res.filter((r) => !r.correct);
    $app.innerHTML = `
      <div class="card center pop">
        <div class="muted">第${c.lesson}回 合格チェック</div>
        <div class="big">${ok} / ${total}</div>
        <div class="stars">${pass ? '⭐ 合格！' : ''}</div>
        <div>${pass ? 'この回の骨組みは大丈夫。前の回の復習も続けよう。' : `あと少し！ ${Math.ceil(total * 7 / 8)}問で合格。練習してから、もう一度やってみよう。`}</div>
      </div>
      ${missed.length ? `<div class="card"><h3>まちがえた問題</h3>${missed.map((r) => {
        const it = Engine.bank[r.id];
        return `<div style="margin:8px 0"><div class="en"><b>${esc(Items.fullSentence(it))}</b></div><div class="muted small">${esc(it.explain)}</div></div>`;
      }).join('')}</div>` : ''}
      <button class="btn" data-go="#/practice/${c.lesson}">練習する</button>
      <button class="btn ghost" data-go="#/">ホームへ</button>`;
  }

  function testResult(c) {
    setNav(null);
    const ok = c.res.filter((r) => r.correct).length;
    const total = c.list.length;
    const byLesson = {};
    c.res.forEach((r) => {
      const l = (Engine.skillById[r.skill] || {}).lesson || 0;
      const b = byLesson[l] || (byLesson[l] = { n: 0, ok: 0 });
      b.n += 1; if (r.correct) b.ok += 1;
    });
    const s = st();
    if (c.res.length >= total) {
      s.tests.push({ form: c.form, ts: new Date().toISOString(), score: ok, total, byLesson });
      Store.save();
      Store.log('test_end', { form: c.form, score: ok, total, byLesson, ms: Date.now() - c.t0 });
    }
    const prev = s.tests.filter((t) => t.total === total).slice(-2, -1)[0];
    $app.innerHTML = `
      <div class="card center pop">
        <div class="muted">チェック ${esc(c.form)}</div>
        <div class="big">${ok} / ${total}</div>
        ${prev ? `<div class="muted">前回（チェック ${esc(prev.form)}）は ${prev.score} / ${prev.total}${ok > prev.score ? ' → 🎉 のびた！' : ''}</div>` : ''}
      </div>
      <div class="card"><h3>回ごとの結果</h3><table class="t"><tr><th>回</th><th>できた</th></tr>
        ${Object.keys(byLesson).sort().map((l) => `<tr><td>第${l}回 ${esc((LESSONS.find((x) => x.id === +l) || {}).title || '')}</td><td>${byLesson[l].ok} / ${byLesson[l].n}</td></tr>`).join('')}</table></div>
      <div class="card"><h3>答え合わせ</h3>${c.res.map((r, i) => {
        const it = c.list[i].item;
        return `<div style="margin:10px 0"><div>${r.correct ? '⭕' : '❌'} <b>${i + 1}.</b> <span class="en">${esc(Items.fullSentence(it))}</span></div><div class="muted small">${esc(it.explain)}</div></div>`;
      }).join('')}</div>
      <button class="btn ghost" data-go="#/">ホームへ</button>`;
  }

  // ─── きろく ───
  function record() {
    setNav('record');
    const s = st();
    const days = Object.keys(s.days).sort();
    const total = days.reduce((a, d) => a + s.days[d].n, 0);
    const minutes = Math.round(days.reduce((a, d) => a + (s.days[d].ms || 0), 0) / 60000);
    const grid = [];
    const d = new Date(); d.setDate(d.getDate() - 27);
    for (let i = 0; i < 28; i++) {
      const k = Store.today(d); const v = s.days[k] ? s.days[k].n : 0;
      grid.push(`<i class="${v >= 20 ? 'l3' : v >= 10 ? 'l2' : v > 0 ? 'l1' : ''}" title="${k} ${v}問">${d.getDate()}</i>`);
      d.setDate(d.getDate() + 1);
    }
    const perSkill = {};
    Object.keys(s.items).forEach((id) => {
      const it = Engine.bank[id]; if (!it) return;
      const p = perSkill[it.skill] || (perSkill[it.skill] = { seen: 0, ok: 0 });
      p.seen += s.items[id].seen; p.ok += s.items[id].ok;
    });
    $app.innerHTML = `
      <div class="top"><h1>きろく</h1>${Engine.streak(s) ? `<span class="chip fire">🔥 ${Engine.streak(s)}日れんぞく</span>` : ''}</div>
      <div class="card"><div class="row center">
        <div><div class="big" style="font-size:1.8rem">${total}</div><div class="muted small">といた問題</div></div>
        <div><div class="big" style="font-size:1.8rem">${days.length}</div><div class="muted small">練習した日</div></div>
        <div><div class="big" style="font-size:1.8rem">${minutes}</div><div class="muted small">分</div></div>
      </div></div>
      <div class="card"><h3>この4週間</h3><div class="days">${grid.join('')}</div><div class="muted small" style="margin-top:6px">色がこいほど、たくさんといた日</div></div>
      ${LESSONS.map((l) => {
        const sk = Engine.skills.filter((x) => x.lesson === l.id);
        return `<div class="card"><h3>第${l.id}回 ${esc(l.title)} ${s.stars[l.id] ? '⭐' : ''}</h3><table class="t">
          ${sk.map((x) => { const ss = s.skills[x.id]; const p = perSkill[x.id]; return `<tr><td>${esc(x.name)}</td><td style="white-space:nowrap">${ss ? '★'.repeat(ss.level) + '☆'.repeat(3 - ss.level) : '—'}</td><td class="muted small" style="white-space:nowrap">${p ? Math.round(p.ok / p.seen * 100) + '%' : ''}</td></tr>`; }).join('')}
        </table></div>`;
      }).join('')}
      ${s.tests.length ? `<div class="card"><h3>チェックテスト</h3><table class="t"><tr><th>日</th><th>テスト</th><th>点</th></tr>${s.tests.map((t) => `<tr><td>${esc(t.ts.slice(0, 10))}</td><td>${esc(t.form)}</td><td>${t.score} / ${t.total}</td></tr>`).join('')}</table></div>` : ''}
      <div class="card"><h3>紙のプリント</h3><p class="muted small">といた紙のプリントやチェックテストを写真で送ると、先生がまるつけして、次の問題づくりに使います。</p>
        <button class="btn sub" data-go="#/paper">📷 紙のプリントを送る</button></div>
      <div class="card"><h3>せってい</h3>
        <label style="display:flex;justify-content:space-between;margin:8px 0">英語の読み上げ（🔊）<input type="checkbox" id="opt-tts" ${s.settings.tts ? 'checked' : ''}></label>
        <label style="display:flex;justify-content:space-between;margin:8px 0">効果音<input type="checkbox" id="opt-sound" ${s.settings.sound ? 'checked' : ''}></label>
        <div class="row" style="margin-top:6px"><input class="ans" id="nick2" maxlength="12" value="${esc(s.profile.name)}" style="font-family:var(--font)" aria-label="ニックネーム"><button class="btn ghost" id="nick2go" style="flex:0 0 96px;margin:0">変える</button></div>
        <p class="muted small">${Store.mode === 'remote' ? '記録は先生のところにも送っています。' : '記録はこの端末の中だけにあります。'}</p>
        <button class="btn ghost" id="export">記録をファイルに書き出す</button>
      </div>`;
    document.getElementById('opt-tts').addEventListener('change', (e) => { s.settings.tts = e.target.checked; Store.save(); });
    document.getElementById('opt-sound').addEventListener('change', (e) => { s.settings.sound = e.target.checked; Store.save(); });
    document.getElementById('nick2go').addEventListener('click', () => {
      const v = document.getElementById('nick2').value.trim().slice(0, 12); if (!v) return;
      s.profile.name = v; Store.save(); toast('変えました');
    });
    document.getElementById('export').addEventListener('click', () => {
      const blob = new Blob([JSON.stringify(Store.exportAll(), null, 1)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = `eb-record-${Store.today()}.json`; a.click();
      Store.log('export', {});
    });
  }

  // ─── 紙のプリントを送る（写真を先生へ。まるつけは先生の側で AI が手伝う） ───
  const SHEETS = [['diagA', 'チェック A（紙）'], ['diagB', 'チェック B（紙）']]
    .concat([1, 2, 3, 4, 5, 6].map((n) => ['p' + n, `第${n}回 練習`]));
  const sheetName = (k) => (SHEETS.find((x) => x[0] === k) || [k, k])[1];
  const MAX_PAGES = 4;

  // 写真を長い辺 1600px の JPEG にして、base64 の本文だけを返す（大きすぎたら小さくし直す）
  async function toJpeg(file) {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((ok, ng) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ng(new Error('decode')); i.src = url; });
      for (const [max, q] of [[1600, 0.8], [1400, 0.7], [1200, 0.6]]) {
        const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
        const c = document.createElement('canvas');
        c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
        const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
        g.drawImage(img, 0, 0, c.width, c.height);
        const d = c.toDataURL('image/jpeg', q);
        const b = d.slice(d.indexOf(',') + 1);
        if (b.length <= 1400000) return { b64: b, thumb: d };
      }
      throw new Error('big');
    } finally { URL.revokeObjectURL(url); }
  }

  function uploadStatus(u) {
    if (u.status === 'graded') return '✅ まるつけ済み';
    if (u.status === 'failed') return '⚠️ もう一度送ってね' + (u.note ? `：${esc(u.note)}` : '');
    return '📨 先生に届いた（まるつけ待ち）';
  }

  async function paper() {
    setNav('record');
    if (Store.mode !== 'remote') {
      $app.innerHTML = `<div class="top"><h1>📷 紙のプリントを送る</h1></div>
        <div class="card"><p>${Store.keyInvalid ? '先生からもらった新しい QR を読むと、ここから写真を送れるようになります。' : 'この端末はまだ先生とつながっていません。先生の QR をカメラで読んで開くと、ここから写真を送れるようになります。'}</p>
        ${Store.standalone ? '<p class="small">ホーム画面のアイコンから開いているときは、アイコンを一度消して、QR から開いた画面で「ホーム画面に追加」をし直してね。</p>' : ''}
        <p class="muted small">紙のプリントは、次の回に先生に見せてね。</p></div>
        <button class="btn ghost" data-go="#/record">きろくへ</button>`;
      return;
    }
    const pick = { sheet: '', files: [] };
    let sending = false;
    const draw = async () => {
      $app.innerHTML = `<div class="top"><h1>📷 紙のプリントを送る</h1></div>
        <div class="card"><p class="small">といたプリントを写真で送ると、先生がまるつけして、次の問題づくりに使います。<b>名前の欄は写らなくて大丈夫。</b></p>
          <h3 style="margin-top:10px">① どのプリント？</h3>
          <div class="sheets">${SHEETS.map(([k, l]) => `<button class="opt${pick.sheet === k ? ' on' : ''}" data-sheet="${k}">${esc(l)}</button>`).join('')}</div>
          <h3 style="margin-top:12px">② 写真をとる（${MAX_PAGES}枚まで）</h3>
          <p class="muted small">明るいところで、紙が画面いっぱいになるように。ななめにならないように。</p>
          <label class="btn sub" style="display:block;text-align:center">写真をえらぶ／とる<input type="file" id="pf" accept="image/*" multiple hidden></label>
          <div class="thumbs" id="thumbs">${pick.files.map((f, i) => `<span class="th"><img src="${f.thumb}" alt="${i + 1}枚目"><button data-rm="${i}" aria-label="けす">×</button></span>`).join('')}</div>
          <button class="btn" id="psend" ${pick.sheet && pick.files.length && !sending ? '' : 'disabled'}>${sending ? '送っています…' : '③ 先生に送る'}</button>
          <p class="muted small" id="pmsg"></p>
        </div>
        <div class="card"><h3>送ったプリント</h3><div id="plist" class="muted small">読みこみ中…</div></div>
        <button class="btn ghost" data-go="#/record">きろくへ</button>`;
      $app.querySelectorAll('[data-sheet]').forEach((b) => b.addEventListener('click', () => { pick.sheet = b.dataset.sheet; draw(); }));
      $app.querySelectorAll('[data-rm]').forEach((b) => b.addEventListener('click', () => { pick.files.splice(+b.dataset.rm, 1); draw(); }));
      document.getElementById('pf').addEventListener('change', async (e) => {
        const msg = document.getElementById('pmsg');
        for (const f of Array.from(e.target.files || [])) {
          if (pick.files.length >= MAX_PAGES) { toast(`${MAX_PAGES}枚までです`); break; }
          msg.textContent = '写真をととのえています…';
          try { pick.files.push(await toJpeg(f)); } catch (err) { toast('この写真は読めませんでした'); }
        }
        draw();
      });
      document.getElementById('psend').addEventListener('click', send);
      listMine();
    };
    const listMine = async () => {
      const el = document.getElementById('plist'); if (!el) return;
      try {
        const rows = (await Store.rpc('eb_my_uploads', { p_key: Store.key })) || [];
        el.innerHTML = rows.length
          ? `<table class="t">${rows.map((u) => `<tr><td style="white-space:nowrap">${esc((u.created_at || '').slice(5, 10).replace('-', '/'))}</td><td>${esc(sheetName(u.sheet))}${u.page > 1 ? ` (${u.page})` : ''}</td><td>${uploadStatus(u)}</td></tr>`).join('')}</table>`
          : 'まだありません';
      } catch (e) { el.textContent = e.status === 404 && e.code !== 'P0002' ? 'この機能は準備中です' : 'いまは読みこめませんでした'; }
    };
    const send = async () => {
      if (sending || !pick.sheet || !pick.files.length) return;
      sending = true;
      const msg = document.getElementById('pmsg');
      const b = document.getElementById('psend'); b.disabled = true; b.textContent = '送っています…';
      pick.files.forEach((f, i) => { if (!f.page) f.page = i + 1; }); // 一部だけ送れたあとの送り直しでも、ページの番号を保つ
      let ok = 0;
      for (let i = 0; i < pick.files.length; i++) {
        msg.textContent = `${i + 1} / ${pick.files.length} 枚目を送っています…`;
        try {
          await Store.rpc('eb_upload_paper', { p_key: Store.key, p_sheet: pick.sheet, p_page: pick.files[i].page, p_image: pick.files[i].b64 });
          ok++;
        } catch (e) {
          sending = false;
          if (e.code === 'P0002') { Store.dropKey(); msg.textContent = '鍵が使えません。先生から新しい QR をもらってね。'; }
          else if (e.status === 404) msg.textContent = 'この機能は準備中です。紙は次の回に先生に見せてね。';
          else if (e.code === '54000') msg.textContent = 'きょうはたくさん送ったので、また明日送ってね。';
          else msg.textContent = '送れませんでした。電波のよいところで、もう一度ためしてね。';
          b.disabled = false; b.textContent = '③ 先生に送る';
          if (ok) pick.files.splice(0, ok);
          Store.log('paper_upload', { sheet: pick.sheet, pages: ok, error: e.code || String(e.status || '') });
          return;
        }
      }
      Store.log('paper_upload', { sheet: pick.sheet, pages: ok });
      sending = false; pick.files = []; pick.sheet = '';
      toast('とどいたよ！');
      await draw();
      document.getElementById('pmsg').textContent = `${ok}枚とどきました。まるつけは先生の方でします。`;
    };
    draw();
  }

  // ─── 道すじ ───
  function route() {
    const h = location.hash.replace(/^#/, '') || '/';
    const [path] = h.split('?');
    const parts = path.split('/').filter(Boolean);
    Store.log('view', { path });
    window.scrollTo(0, 0);
    if (!parts.length) return home();
    if (parts[0] === 'lesson') return lesson(+parts[1] || 1);
    if (parts[0] === 'video') return video(+parts[1] || 1);
    if (parts[0] === 'practice') {
      const n = +parts[1] || currentLesson();
      const op = Array.from(new Set(openedList().concat([n])));
      if (!st().opened[n]) { st().opened[n] = true; Store.save(); }
      return startSet('practice', Engine.buildPractice(st(), n, op, 10), { lesson: n });
    }
    if (parts[0] === 'check') {
      const n = +parts[1] || currentLesson();
      return startSet('check', Engine.buildCheck(st(), n, 8), { lesson: n });
    }
    if (parts[0] === 'test') {
      const f = parts[1] === 'B' ? 'B' : 'A';
      if (!DIAG || !DIAG.forms || !DIAG.forms[f]) { $app.innerHTML = '<div class="card">チェックテストは準備中です。</div><button class="btn ghost" data-go="#/">ホームへ</button>'; setNav('home'); return; }
      return startSet('test', DIAG.forms[f].items.map((it) => ({ id: it.id, item: it, why: 'test' })), { form: f });
    }
    if (parts[0] === 'record') return record();
    if (parts[0] === 'paper') return paper();
    home();
  }
  document.addEventListener('click', (e) => {
    const g = e.target.closest('[data-go]');
    if (g) { e.preventDefault(); const to = g.dataset.go; if (location.hash === to) route(); else location.hash = to; }
  });
  window.addEventListener('hashchange', route);

  async function getJSON(u) { const r = await fetch(u, { cache: 'no-cache' }); if (!r.ok) throw new Error(u + ' ' + r.status); return r.json(); }
  async function boot() {
    Items.Speech.init();
    await Store.init();
    const files = ['data/skills.json', 'data/lessons.json', 'data/items_l1-3.json', 'data/items_l4-6.json', 'data/diagnostic.json', 'data/items_ai.json'];
    const got = await Promise.allSettled(files.map(getJSON));
    const val = (i) => (got[i].status === 'fulfilled' ? got[i].value : null);
    if (!val(0) || !val(1)) { $app.innerHTML = '<div class="card">読みこみに失敗しました。電波のよいところで、もう一度ひらいてください。</div>'; return; }
    LESSONS = val(1).lessons;
    DIAG = val(4);
    const remote = await Store.remoteItems();
    Engine.load(val(0), [(val(2) || {}).items, (val(3) || {}).items, (val(5) || {}).items, remote]);
    Store.log('app_open', { mode: Store.mode, items: Object.keys(Engine.bank).length, ua: navigator.userAgent.slice(0, 120), w: window.innerWidth });
    route();
  }
  // 動作確認用（画面には出ない）
  window.EB_DEBUG = { get current() { return current; }, route };
  boot();
})();
