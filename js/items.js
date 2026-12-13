// 問題の画面（5 つの形）。mode: practice＝ヒントのあともう一度／check＝1 回で答え合わせ／test＝答え合わせは最後
(function () {
  'use strict';
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const norm = (s) => String(s || '').trim().replace(/[’‘`´]/g, "'").replace(/\s+/g, ' ').replace(/[.?!]+$/, '').toLowerCase();
  // 短い形を長い形にそろえる（aren't = are not など）。's は is と「〜の」があるのでそのまま
  const expand = (s) => norm(s).replace(/\bcan't\b/g, 'cannot').replace(/\bcan not\b/g, 'cannot').replace(/\bwon't\b/g, 'will not')
    .replace(/n't\b/g, ' not').replace(/'m\b/g, ' am').replace(/'re\b/g, ' are').replace(/\s+/g, ' ');
  const DEFAULT_HINT = '主語（だれが）はどれ？ 動詞（どうする・＝）はどれ？ 助っ人（do・does・can）は要る？';

  function joinTokens(toks, end) {
    let s = toks.filter((t) => t !== '').join(' ').replace(/ ([,.!?])/g, '$1');
    s = s.charAt(0).toUpperCase() + s.slice(1);
    return s + (end || '');
  }
  function isProper(item, tok) {
    return tok === 'I' || /^I'/.test(tok) || (item.proper || []).indexOf(tok) >= 0;
  }
  function shownToken(item, tok, i) {
    if (i === 0 && !isProper(item, tok)) return tok.charAt(0).toLowerCase() + tok.slice(1);
    return tok;
  }
  function fullSentence(item) {
    switch (item.type) {
      case 'choice': return item.sentence ? item.sentence.replace('___', item.answer) : item.answer;
      case 'input': return item.sentence.replace('___', item.answer[0]);
      case 'reorder': return joinTokens(item.tokens, item.end);
      case 'tag': return joinTokens(item.tokens, item.end);
      case 'spot': {
        const t = item.tokens.slice();
        t[item.wrong] = (item.fix === '（消す）') ? '' : item.fix;
        return joinTokens(t, item.end);
      }
      default: return '';
    }
  }
  function shuffled(arr, notEqualTo) {
    let out;
    let guard = 0;
    do { out = arr.slice().sort(() => Math.random() - 0.5); } while (notEqualTo && arr.length > 1 && out.join('\u0001') === notEqualTo.join('\u0001') && guard++ < 20);
    return out;
  }
  // mark = { v: ['am'] } のように、色を付ける語（役ごと）。各語は文の中で最初に出たところだけ
  function sentenceHTML(sentence, fill, mark) {
    const roles = mark || {};
    const used = new Set();
    return String(sentence).split(' ').map((tok) => {
      if (tok.includes('___')) {
        const i = tok.indexOf('___');
        return esc(tok.slice(0, i)) + `<span class="blank">${fill ? esc(fill) : '&nbsp;'}</span>` + esc(tok.slice(i + 3));
      }
      const m = tok.match(/^([A-Za-z'’]+)(.*)$/);
      if (m) {
        for (const r of Object.keys(roles)) {
          if ((roles[r] || []).includes(m[1]) && !used.has(r + ':' + m[1])) {
            used.add(r + ':' + m[1]);
            return `<span class="b ${esc(r)}">${esc(m[1])}</span>${esc(m[2])}`;
          }
        }
      }
      return esc(tok);
    }).join(' ');
  }

  // 読み上げ（英語）。前に作った音声（media/say/・tools/edu/make_say.py）があればそれを <audio> で鳴らす。
  // iPhone は消音モードだと端末の読み上げ（speechSynthesis）を鳴らさないが、<audio> は動画と同じく鳴る。
  // 音声の無い文（AI が作って採用した問題など）は端末の読み上げで読む
  const Speech = {
    voice: null, files: {}, audio: null,
    init() {
      fetch('media/say/index.json', { cache: 'no-cache' })
        .then((r) => (r.ok ? r.json() : null)).then((m) => { this.files = (m && m.files) || {}; }).catch(() => {});
      if (!('speechSynthesis' in window)) return;
      const pick = () => {
        const vs = speechSynthesis.getVoices();
        this.voice = vs.find((v) => /en-US/i.test(v.lang) && /Samantha|Google US|Aria|Jenny/i.test(v.name)) || vs.find((v) => /^en/i.test(v.lang)) || null;
      };
      pick();
      speechSynthesis.onvoiceschanged = pick;
    },
    can(text) { return !!(text && (this.files[text] || 'speechSynthesis' in window)); },
    // 鳴らし方を返す: 'file'（音声ファイル）／'speech'（端末の読み上げ）／''（鳴らせない）
    say(text) {
      if (!text) return '';
      const key = this.files[text];
      if (key) {
        if ('speechSynthesis' in window) speechSynthesis.cancel();
        const a = this.audio || (this.audio = new Audio());
        a.src = `media/say/${key}.mp3`;
        const p = a.play();
        if (p && p.catch) p.catch(() => this.speak(text));
        return 'file';
      }
      return this.speak(text) ? 'speech' : '';
    },
    speak(text) {
      if (!('speechSynthesis' in window) || !text) return false;
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'en-US'; u.rate = 0.85;
      if (this.voice) u.voice = this.voice;
      speechSynthesis.speak(u);
      return true;
    }
  };

  // 効果音（ファイルを使わずに鳴らす・短く小さく）
  const Sound = {
    ctx: null,
    beep(kind) {
      if (!window.Store || !Store.state.settings.sound) return;
      try {
        this.ctx = this.ctx || new (window.AudioContext || window.webkitAudioContext)();
        const notes = kind === 'ok' ? [660, 880] : [300];
        notes.forEach((f, i) => {
          const o = this.ctx.createOscillator(); const g = this.ctx.createGain();
          o.type = 'sine'; o.frequency.value = f;
          const t = this.ctx.currentTime + i * 0.09;
          g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.12, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
          o.connect(g); g.connect(this.ctx.destination); o.start(t); o.stop(t + 0.18);
        });
      } catch (e) { /* 鳴らせない端末は黙る */ }
    }
  };

  // 1 問を描く。ctx: {mode, onAnswer(result), onHint()}。答えが決まったら onAnswer を 1 回だけ呼ぶ
  function render(root, item, ctx) {
    const mode = ctx.mode || 'practice';
    const maxTries = mode === 'practice' ? 2 : 1;
    const t0 = Date.now();
    let tries = 0, done = false, hinted = false;
    const meta = Engine.skillById[item.skill];
    root.innerHTML = `
      <div class="qmeta"><span>${esc(meta ? meta.name : '')}</span><span class="lvdot">${'★'.repeat(item.level)}</span></div>
      <div class="prompt">${esc(item.prompt)}</div>
      ${item.ja ? `<div class="ja">${esc(item.ja)}</div>` : ''}
      <div class="qbody"></div>
      <div class="fbwrap"></div>`;
    const body = root.querySelector('.qbody');
    const fbw = root.querySelector('.fbwrap');

    function feedback(kind, html) { fbw.innerHTML = `<div class="fb ${kind} pop">${html}</div>`; }
    function sayBtn() {
      return (Store.state.settings.tts && Speech.can(fullSentence(item))) ? `<button class="say" data-say="1" aria-label="読み上げ">🔊 きく</button>` : '';
    }
    fbw.addEventListener('click', (e) => { if (e.target.closest('[data-say]')) { const how = Speech.say(fullSentence(item)); Store.log('tts', { item: item.id, how }); } });

    // tries 回目の答えを受けて、次へ進むかもう一度かを決める
    function judge(ok, response, retry) {
      if (done) return;
      tries += 1;
      if (mode === 'test') { finish(ok, response); return; }
      if (ok) {
        Sound.beep('ok');
        feedback('ok', `<div class="ttl">⭕ せいかい！</div><div class="full">${esc(fullSentence(item))}${sayBtn()}</div><div>${esc(item.explain)}</div>`);
        finish(tries === 1, response, true);
        return;
      }
      Sound.beep('ng');
      if (tries < maxTries) {
        hinted = true;
        if (ctx.onHint) ctx.onHint();
        feedback('hint', `<div class="ttl">💡 おしい！ もう一度</div><div>${esc(item.hint || DEFAULT_HINT)}</div>`);
        if (retry) retry();
        return;
      }
      feedback('ng', `<div class="ttl">こたえ</div><div class="full">${esc(fullSentence(item))}${sayBtn()}</div><div>${esc(item.explain)}</div>${mode === 'practice' ? '<div class="muted small">この問題は、少しあとでもう一度出ます。</div>' : ''}`);
      finish(false, response, false);
    }
    function finish(correct, response, solved) {
      if (done) return;
      done = true;
      root.querySelectorAll('button.opt, button.tok, input.ans, .qbody button').forEach((b) => { if (!b.dataset.keep) b.disabled = true; });
      ctx.onAnswer({ correct: !!correct, solved: solved === undefined ? !!correct : !!solved, tries, hinted, response: String(response || '').slice(0, 200), ms: Date.now() - t0 });
    }

    if (item.type === 'choice') {
      const isSentenceOpts = !item.sentence;
      body.innerHTML = (item.sentence ? `<div class="sentence">${sentenceHTML(item.sentence, '', item.mark)}</div>` : '') +
        `<div class="opts">${shuffled(item.options).map((o) => `<button class="opt ${/[ぁ-んァ-ン一-龥]/.test(o) ? 'ja-opt' : ''}" data-v="${esc(o)}">${esc(o)}</button>`).join('')}</div>`;
      body.querySelectorAll('.opt').forEach((b) => b.addEventListener('click', () => {
        const v = b.dataset.v;
        const ok = v === item.answer;
        if (mode === 'test') { b.classList.add('right'); judge(ok, v); return; }
        if (ok) {
          b.classList.add('right');
          if (!isSentenceOpts) { const bl = body.querySelector('.blank'); if (bl) bl.textContent = v; }
        } else { b.classList.add('wrong', 'shake'); b.disabled = true; }
        judge(ok, v, () => {});
        if (done && !ok) {
          body.querySelectorAll('.opt').forEach((x) => { if (x.dataset.v === item.answer) x.classList.add('right'); });
        }
      }));
    } else if (item.type === 'input') {
      body.innerHTML = `<div class="sentence">${sentenceHTML(item.sentence, '', item.mark)}</div>
        ${item.base ? `<div class="muted">もとの語：<span class="en"><b>${esc(item.base)}</b></span></div>` : ''}
        <input class="ans" type="text" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" inputmode="latin" placeholder="ここに書く" aria-label="こたえ">
        <button class="btn" data-submit="1">こたえる</button>`;
      const inp = body.querySelector('input');
      const go = () => {
        const v = inp.value;
        if (!v.trim()) { inp.focus(); return; }
        const ok = item.answer.some((a) => norm(a) === norm(v));
        if (!ok && item.answer.some((a) => expand(a) === expand(v) && /'/.test(a) && !/'/.test(norm(v)))) {
          // 意味は合っている・形だけ（1語の短い形で、の指示）。回数は減らさない
          feedback('hint', '<div class="ttl">👍 意味は合ってるよ！</div><div>（　）には1語だけ。短い形（aren\'t・don\'t など）で書こう。</div>');
          inp.select();
          return;
        }
        if (!ok) inp.classList.add('shake');
        setTimeout(() => inp.classList.remove('shake'), 300);
        judge(ok, v, () => { inp.select(); });
        if (ok) { const bl = body.querySelector('.blank'); if (bl) bl.textContent = v.trim(); }
        if (done) body.querySelector('[data-submit]').classList.add('hidden');
      };
      body.querySelector('[data-submit]').addEventListener('click', go);
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } });
      setTimeout(() => inp.focus({ preventScroll: true }), 50);
    } else if (item.type === 'reorder') {
      const pool = shuffled(item.tokens.map((t, i) => ({ t, i })), item.tokens.map((t, i) => ({ t, i })));
      const picked = [];
      body.innerHTML = `<div class="tokens answer-line"></div><div class="tokens pool"></div>
        <div class="row"><button class="btn ghost" data-undo="1">1つもどす</button><button class="btn" data-submit="1" disabled>こたえる</button></div>`;
      const line = body.querySelector('.answer-line');
      const pl = body.querySelector('.pool');
      const goBtn = body.querySelector('[data-submit]');
      // 並べている途中は文頭を大文字にしない（どれが先頭かのヒントにならないように）
      const disp = (tok) => (isProper(item, tok) ? tok : tok.charAt(0).toLowerCase() + tok.slice(1));
      function draw() {
        line.innerHTML = (picked.length ? picked.map((p, k) => `<button class="tok" data-k="${k}">${esc(disp(p.t))}</button>`).join('') : '<span class="muted small" style="align-self:center">下の語を、文のはじめから順にタップ</span>') + `<span class="end">${esc(item.end)}</span>`;
        pl.innerHTML = pool.map((p, k) => `<button class="tok ${picked.indexOf(p) >= 0 ? 'used' : ''}" data-p="${k}">${esc(disp(p.t))}</button>`).join('');
        goBtn.disabled = picked.length !== pool.length || done;
      }
      body.addEventListener('click', (e) => {
        if (done) return;
        const a = e.target.closest('[data-p]'); const b = e.target.closest('[data-k]');
        if (a) { const p = pool[+a.dataset.p]; if (picked.indexOf(p) < 0) picked.push(p); draw(); }
        else if (b) { picked.splice(+b.dataset.k, 1); draw(); }
        else if (e.target.closest('[data-undo]')) { picked.pop(); draw(); }
        else if (e.target.closest('[data-submit]')) {
          const seq = picked.map((p) => norm(p.t));
          const cands = [item.tokens].concat(item.alts || []);
          const ok = cands.some((c) => c.length === seq.length && c.every((t, i) => norm(t) === seq[i]));
          judge(ok, picked.map((p) => p.t).join(' '), () => { picked.length = 0; draw(); });
          if (done) { body.querySelector('[data-undo]').classList.add('hidden'); goBtn.classList.add('hidden'); }
        }
      });
      draw();
    } else if (item.type === 'tag') {
      const sel = { subject: new Set(), verb: new Set() };
      let phase = 'subject';
      body.innerHTML = `<div class="step-label"></div><div class="tokens tagline"></div><button class="btn" data-next="1">けってい</button>`;
      const lab = body.querySelector('.step-label');
      const tl = body.querySelector('.tagline');
      const nb = body.querySelector('[data-next]');
      function draw() {
        lab.innerHTML = phase === 'subject'
          ? '① <span class="b s">主語</span>（だれが・なにが）を<b>ぜんぶ</b>タップ'
          : '② <span class="b v">動詞</span>（どうする・＝）をタップ';
        tl.innerHTML = item.tokens.map((t, i) => {
          const c = sel.subject.has(i) ? 'sel-s' : sel.verb.has(i) ? 'sel-v' : '';
          return `<button class="tok ${c}" data-i="${i}">${esc(t)}</button>`;
        }).join('') + `<span class="end en">${esc(item.end)}</span>`;
        nb.textContent = phase === 'subject' ? 'つぎへ（動詞をえらぶ）' : 'こたえる';
        nb.disabled = sel[phase].size === 0;
      }
      tl.addEventListener('click', (e) => {
        if (done) return;
        const b = e.target.closest('[data-i]'); if (!b) return;
        const i = +b.dataset.i;
        const other = phase === 'subject' ? sel.verb : sel.subject;
        if (other.has(i)) return;
        if (sel[phase].has(i)) sel[phase].delete(i); else sel[phase].add(i);
        draw();
      });
      nb.addEventListener('click', () => {
        if (done) return;
        if (phase === 'subject') { phase = 'verb'; draw(); return; }
        const same = (a, b) => a.size === b.length && b.every((x) => a.has(x));
        const okS = same(sel.subject, item.targets.subject);
        const okV = same(sel.verb, item.targets.verb);
        const resp = `S:${[...sel.subject].join(',')} V:${[...sel.verb].join(',')}`;
        judge(okS && okV, resp, () => {
          if (!okS) { sel.subject.clear(); sel.verb.clear(); phase = 'subject'; } else { sel.verb.clear(); phase = 'verb'; }
          draw();
        });
        if (done && mode !== 'test') {
          sel.subject = new Set(item.targets.subject); sel.verb = new Set(item.targets.verb);
          phase = 'verb'; draw(); nb.classList.add('hidden');
          tl.querySelectorAll('button').forEach((b) => { b.disabled = true; });
        }
      });
      draw();
    } else if (item.type === 'spot') {
      let stage = 'find';
      body.innerHTML = `<div class="step-label">① まちがっている語を1つタップ</div><div class="tokens spotline"></div><div class="fixarea"></div>`;
      const sl = body.querySelector('.spotline');
      const fa = body.querySelector('.fixarea');
      sl.innerHTML = item.tokens.map((t, i) => `<button class="tok" data-i="${i}">${esc(t)}</button>`).join('') + `<span class="end en">${esc(item.end)}</span>`;
      sl.addEventListener('click', (e) => {
        if (done || stage !== 'find') return;
        const b = e.target.closest('[data-i]'); if (!b) return;
        const i = +b.dataset.i;
        if (i === item.wrong) {
          b.classList.add('picked');
          stage = 'fix';
          body.querySelector('.step-label').textContent = '② 正しくなおそう';
          const del = item.fix === '（消す）';
          fa.innerHTML = `<input class="ans" type="text" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="正しい語を書く" aria-label="なおした語">
            <div class="row"><button class="btn ghost" data-del="1">この語を消す</button><button class="btn" data-fix="1">こたえる</button></div>`;
          const inp = fa.querySelector('input');
          const check = (v, isDel) => {
            const ok = isDel ? del : (!del && expand(v) === expand(item.fix));
            judge(ok, isDel ? '(del)' : v, () => { inp.value = ''; inp.focus(); });
            if (done) fa.querySelectorAll('button').forEach((x) => x.classList.add('hidden'));
          };
          fa.querySelector('[data-fix]').addEventListener('click', () => { if (inp.value.trim()) check(inp.value, false); else inp.focus(); });
          fa.querySelector('[data-del]').addEventListener('click', () => check('', true));
          inp.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && inp.value.trim()) { ev.preventDefault(); check(inp.value, false); } });
          setTimeout(() => inp.focus({ preventScroll: true }), 50);
        } else {
          b.classList.add('shake');
          setTimeout(() => b.classList.remove('shake'), 300);
          judge(false, 'pick:' + i, () => {});
          if (done && mode !== 'test') sl.querySelector(`[data-i="${item.wrong}"]`).classList.add('picked');
        }
      });
    } else {
      body.innerHTML = '<p class="muted">この問題は表示できません。</p>';
      finish(false, 'unsupported');
    }
  }

  window.Items = { render, fullSentence, joinTokens, esc, norm, Speech, Sound };
})();
