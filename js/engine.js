// 問題の選び方と、答えたあとの記録の進め方。
// 根拠（docs/methods.md）: 思い出す練習・間をあけた復習（ライトナー箱）・まぜて出す・出来に合わせたレベル。
(function () {
  'use strict';
  const DAY = 86400000;
  const BOX_DAYS = [0, 1, 2, 4, 8, 16]; // 箱 n に入ったら何日後にもう一度
  const UP = 4, DOWN = 2, WIN = 5;      // 直近 5 問で 4 問正解なら上へ、2 問以下なら下へ

  const Engine = {
    bank: {},        // id -> item
    bySL: {},        // 'skill|level' -> [id]
    skills: [],      // skills.json の skills
    skillById: {},
    lessons: [],

    load(skillsJson, itemLists) {
      this.skills = skillsJson.skills;
      this.levels = skillsJson.levels || {};
      this.skillById = {};
      this.skills.forEach((s) => { this.skillById[s.id] = s; });
      this.bank = {}; this.bySL = {};
      itemLists.forEach((list) => (list || []).forEach((it) => this.add(it)));
    },
    add(it) {
      if (!it || !it.id || !this.skillById[it.skill] || this.bank[it.id]) return;
      this.bank[it.id] = it;
      const k = it.skill + '|' + it.level;
      (this.bySL[k] = this.bySL[k] || []).push(it.id);
    },
    lessonSkills(n) { return this.skills.filter((s) => s.lesson === n).map((s) => s.id); },
    count(skill, level) { return (this.bySL[skill + '|' + level] || []).length; },

    skillState(st, id) {
      if (!st.skills[id]) st.skills[id] = { level: 1, hist: [] };
      return st.skills[id];
    },
    lessonLevel(st, n) {
      const ids = this.lessonSkills(n);
      if (!ids.length) return 0;
      let sum = 0;
      ids.forEach((id) => { sum += (st.skills[id] ? st.skills[id].level : 1); });
      return sum / ids.length;
    },
    dueItems(st, lessons, now) {
      const t = now || Date.now();
      const okSkill = new Set();
      lessons.forEach((n) => this.lessonSkills(n).forEach((s) => okSkill.add(s)));
      return Object.keys(st.items)
        .filter((id) => this.bank[id] && okSkill.has(this.bank[id].skill) && st.items[id].due <= t)
        .sort((a, b) => st.items[a].due - st.items[b].due);
    },

    // その技能のいまのレベルから 1 問。まだ見ていない問題 → 前に見たのが古い問題 の順
    pickOne(st, skill, level, exclude) {
      for (let lv = level; lv >= 1; lv--) {
        const ids = (this.bySL[skill + '|' + lv] || []).filter((id) => !exclude.has(id));
        if (!ids.length) continue;
        const fresh = ids.filter((id) => !st.items[id]);
        if (fresh.length) return fresh[Math.floor(Math.random() * fresh.length)];
        ids.sort((a, b) => (st.items[a].last || 0) - (st.items[b].last || 0));
        return ids[0];
      }
      return null;
    },

    // 練習のセット: 復習（期限が来たもの）を 3 割まで ＋ その回の技能 ＋ 前の回の技能を少しまぜる
    buildPractice(st, focusLesson, openedLessons, n) {
      n = n || 10;
      const used = new Set();
      const out = [];
      const opened = openedLessons.length ? openedLessons : [focusLesson];
      const due = this.dueItems(st, opened).slice(0, Math.ceil(n * 0.3));
      due.forEach((id) => { used.add(id); out.push({ id, why: 'review' }); });

      const focus = this.lessonSkills(focusLesson);
      const others = opened.filter((x) => x !== focusLesson).flatMap((x) => this.lessonSkills(x));
      const nMix = others.length ? Math.min(2, n - out.length) : 0;
      let guard = 0;
      // その回の技能を、レベルが低い（にがて）順に回して出す
      const order = focus.slice().sort((a, b) => this.skillState(st, a).level - this.skillState(st, b).level || Math.random() - 0.5);
      while (out.length < n - nMix && guard++ < 200) {
        const sk = order[guard % order.length];
        const id = this.pickOne(st, sk, this.skillState(st, sk).level, used);
        if (id) { used.add(id); out.push({ id, why: 'focus' }); }
      }
      const mix = others.slice().sort(() => Math.random() - 0.5);
      for (let i = 0; i < mix.length && out.length < n; i++) {
        const id = this.pickOne(st, mix[i], this.skillState(st, mix[i]).level, used);
        if (id) { used.add(id); out.push({ id, why: 'mix' }); }
      }
      return this.spread(out);
    },

    // 合格チェック: その回の技能から、レベル 2・3 を中心に 8 問（ヒントなし）
    buildCheck(st, lesson, n) {
      n = n || 8;
      const used = new Set();
      const out = [];
      const sk = this.lessonSkills(lesson);
      let i = 0;
      while (out.length < n && i < 200) {
        const s = sk[i % sk.length];
        const lv = (i % 3 === 2) ? 3 : 2;
        const pool = (this.bySL[s + '|' + lv] || []).concat(this.bySL[s + '|' + (lv === 3 ? 2 : 3)] || []).filter((id) => !used.has(id));
        if (pool.length) {
          const id = pool[Math.floor(Math.random() * pool.length)];
          used.add(id); out.push({ id, why: 'check' });
        }
        i++;
      }
      return this.spread(out);
    },

    // 同じ技能が続かないように並べる（まぜて出す）
    spread(list) {
      const rest = list.slice().sort(() => Math.random() - 0.5);
      const out = [];
      while (rest.length) {
        const prev = out.length ? this.bank[out[out.length - 1].id].skill : null;
        let k = rest.findIndex((x) => this.bank[x.id].skill !== prev);
        if (k < 0) k = 0;
        out.push(rest.splice(k, 1)[0]);
      }
      // 1 問目はやさしめ（レベルが一番低いもの）にして入りやすく
      let easiest = 0;
      out.forEach((x, i) => { if (this.bank[x.id].level < this.bank[out[easiest].id].level) easiest = i; });
      if (easiest) out.unshift(out.splice(easiest, 1)[0]);
      return out;
    },

    // 答えの記録。result: {correct: 一回目で正解か, solved: 最後に正解にたどり着いたか, mode}
    record(st, item, result) {
      const now = Date.now();
      const s = st.items[item.id] || { box: 0, seen: 0, ok: 0 };
      s.seen += 1; s.last = now;
      if (result.correct) {
        s.ok += 1;
        s.box = Math.min(5, (s.box || 0) + 1);
      } else if (result.solved) {
        s.box = 1;
      } else {
        s.box = 0;
      }
      s.due = s.box === 0 ? now : startOfDay(now) + BOX_DAYS[s.box] * DAY;
      st.items[item.id] = s;

      // レベルの上げ下げは、そのレベルの問題の出来だけで決める（復習で出た低いレベルは数えない）
      let change = 0;
      const sk = this.skillState(st, item.skill);
      if (item.level === sk.level && result.mode !== 'test') {
        sk.hist.push(result.correct ? 1 : 0);
        if (sk.hist.length > WIN) sk.hist = sk.hist.slice(-WIN);
        const ok = sk.hist.reduce((a, b) => a + b, 0);
        if (sk.hist.length >= WIN && ok >= UP && sk.level < 3) { sk.level += 1; sk.hist = []; change = 1; }
        else if (sk.hist.length >= WIN && ok <= DOWN && sk.level > 1) { sk.level -= 1; sk.hist = []; change = -1; }
      }
      const d = st.days[Store.today()] || (st.days[Store.today()] = { n: 0, ok: 0, ms: 0 });
      d.n += 1; if (result.correct) d.ok += 1; d.ms += Math.min(result.ms || 0, 180000);
      return { change, level: sk.level };
    },

    streak(st) {
      let n = 0;
      const d = new Date();
      if (!st.days[Store.today(d)]) d.setDate(d.getDate() - 1); // 今日まだでも、昨日までの連続は見せる
      while (st.days[Store.today(d)] && st.days[Store.today(d)].n > 0) { n++; d.setDate(d.getDate() - 1); }
      return n;
    }
  };
  function startOfDay(t) { const d = new Date(t); d.setHours(4, 0, 0, 0); return d.getTime(); }
  window.Engine = Engine;
})();
