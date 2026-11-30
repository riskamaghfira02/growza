/* Growza — pemantau perjalanan belajar
 * Vanilla JS, data tersimpan di localStorage browser.
 */
(() => {
  'use strict';

  // ================= Utils =================
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const pad = (n) => String(n).padStart(2, '0');
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parseD = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
  const today = () => ymd(new Date());
  const startOfWeek = (d) => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); return addDays(x, -((x.getDay() + 6) % 7)); };
  const weekKey = (d) => ymd(startOfWeek(d));
  const monthKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
  const diffDays = (a, b) => Math.round((parseD(b) - parseD(a)) / 864e5);
  const clamp = (n, a, b) => Math.min(b, Math.max(a, n));

  const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const DOW = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
  const DOW_MON = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
  const fmtDate = (s, withDow = true) => { const d = parseD(s); return `${withDow ? DOW[d.getDay()] + ', ' : ''}${d.getDate()} ${MON[d.getMonth()]} ${d.getFullYear()}`; };
  const fmtShort = (s) => { const d = parseD(s); return `${d.getDate()} ${MON[d.getMonth()]}`; };
  const fmtMin = (m) => { m = Math.round(m || 0); const h = Math.floor(m / 60), r = m % 60; return h ? (r ? `${h}j ${r}m` : `${h} jam`) : `${r} mnt`; };

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const safeUrl = (u) => {
    u = String(u || '').trim();
    if (!u) return '';
    if (!/^[a-z][a-z0-9+.-]*:/i.test(u)) u = 'https://' + u;
    try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x.href : ''; } catch { return ''; }
  };
  const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } };
  const parseLinks = (text) => String(text || '').split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
    const i = l.lastIndexOf('|');
    const title = i > -1 ? l.slice(0, i).trim() : '';
    const url = safeUrl(i > -1 ? l.slice(i + 1) : l);
    return url ? { title: title || hostOf(url), url } : null;
  }).filter(Boolean);
  const linksToText = (links) => (links || []).map((l) => (l.title && l.title !== hostOf(l.url) ? `${l.title} | ${l.url}` : l.url)).join('\n');
  const linkChips = (links) => (links || []).length
    ? `<div class="links">${links.map((l) => `<a class="link-chip" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer" title="${esc(l.url)}">🔗 ${esc(l.title)}</a>`).join('')}</div>` : '';

  // Bridge provided by the Android app (null in a normal browser)
  const NATIVE = window.GrowzaAndroid || null;

  // ================= State =================
  const KEY = 'growza:v1';
  const defaults = () => ({
    profile: { name: '' },
    theme: 'system',
    subjects: [],
    logs: [],
    goals: [],
    targets: { weeklyMinutes: 300, dailyMinutes: 30, monthlySubs: 4 },
    reminder: { enabled: true, time: '19:00', days: [0, 1, 2, 3, 4, 5, 6], lastNotified: '', lastDeadlineNotified: '' },
    quoteOffset: 0,
    seenBadges: [],
    deleted: {},
    settingsU: 0,
    sync: { token: '', gistId: '', last: 0 },
  });
  let S;
  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      const d = defaults();
      if (!raw) return d;
      const p = JSON.parse(raw);
      return { ...d, ...p, profile: { ...d.profile, ...p.profile }, targets: { ...d.targets, ...p.targets }, reminder: { ...d.reminder, ...p.reminder }, sync: { ...d.sync, ...p.sync } };
    } catch { return defaults(); }
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { toast('⚠️ Gagal menyimpan data di browser ini'); }
    syncNative();
  }
  function syncNative() {
    if (!NATIVE || !S) return;
    try {
      const R = S.reminder;
      NATIVE.syncState(JSON.stringify({
        enabled: R.enabled, time: R.time, days: R.days, name: S.profile.name,
        lastLog: S.logs.reduce((m, l) => (l.date > m ? l.date : m), ''),
        streak: streak(),
        due: deadlineItems().filter((i) => i.days <= 30).map((i) => ({ date: i.date, title: i.title })),
      }));
    } catch { /* ignore */ }
  }
  S = load();

  // ================= Derived =================
  const subjProgress = (s) => (s.subs.length ? Math.round(s.subs.reduce((a, x) => a + (x.progress || 0), 0) / s.subs.length) : 0);
  const overallProgress = () => (S.subjects.length ? Math.round(S.subjects.reduce((a, s) => a + subjProgress(s), 0) / S.subjects.length) : 0);
  const allSubs = () => S.subjects.flatMap((s) => s.subs.map((x) => ({ ...x, subject: s })));
  const subjectById = (id) => S.subjects.find((s) => s.id === id);
  const logDates = () => new Set(S.logs.map((l) => l.date));
  const minutesOn = (date) => S.logs.filter((l) => l.date === date).reduce((a, l) => a + (+l.minutes || 0), 0);
  const minutesBetween = (from, to) => S.logs.filter((l) => l.date >= from && l.date <= to).reduce((a, l) => a + (+l.minutes || 0), 0);
  const totalMinutes = () => S.logs.reduce((a, l) => a + (+l.minutes || 0), 0);

  function streak() {
    const set = logDates();
    let d = new Date();
    if (!set.has(ymd(d))) d = addDays(d, -1);
    let n = 0;
    while (set.has(ymd(d))) { n++; d = addDays(d, -1); }
    return n;
  }
  function bestStreak() {
    const dates = [...logDates()].sort();
    let best = 0, cur = 0, prev = null;
    for (const s of dates) { cur = prev && diffDays(prev, s) === 1 ? cur + 1 : 1; best = Math.max(best, cur); prev = s; }
    return best;
  }

  const LEVELS = [
    [0, '🌰', 'Benih'], [100, '🌱', 'Kecambah'], [300, '🌿', 'Tunas'], [600, '🍃', 'Daun Muda'],
    [1000, '🪴', 'Semai Tangguh'], [1600, '🌳', 'Pohon Muda'], [2500, '🌲', 'Pohon Rindang'],
    [4000, '🏞️', 'Hutan Kecil'], [6000, '🏔️', 'Legenda Hutan'],
  ];
  function xp() {
    const done = allSubs().filter((x) => x.progress >= 100).length;
    const goals = S.goals.filter((g) => g.done).length;
    return Math.round(totalMinutes() / 5) + S.logs.length * 5 + done * 50 + goals * 30 + streak() * 10;
  }
  function level() {
    const x = xp();
    let i = 0;
    while (i + 1 < LEVELS.length && x >= LEVELS[i + 1][0]) i++;
    const [base, ico, name] = LEVELS[i];
    const next = LEVELS[i + 1];
    const pct = next ? Math.round(((x - base) / (next[0] - base)) * 100) : 100;
    return { n: i + 1, ico, name, xp: x, next: next ? next[0] : null, nextName: next ? next[2] : null, pct };
  }

  const BADGES = [
    { id: 'first-log', ico: '✍️', name: 'Langkah Pertama', desc: 'Catat sesi pertama', test: () => S.logs.length >= 1 },
    { id: 'streak-3', ico: '🔥', name: 'Panas 3 Hari', desc: 'Streak 3 hari', test: () => bestStreak() >= 3 },
    { id: 'streak-7', ico: '⚡', name: 'Seminggu Penuh', desc: 'Streak 7 hari', test: () => bestStreak() >= 7 },
    { id: 'streak-30', ico: '👑', name: 'Raja Konsisten', desc: 'Streak 30 hari', test: () => bestStreak() >= 30 },
    { id: 'sub-1', ico: '✅', name: 'Tuntas!', desc: '1 sub materi selesai', test: () => allSubs().some((x) => x.progress >= 100) },
    { id: 'sub-10', ico: '🏅', name: 'Kolektor Ilmu', desc: '10 sub materi selesai', test: () => allSubs().filter((x) => x.progress >= 100).length >= 10 },
    { id: 'subject-done', ico: '🏆', name: 'Master Materi', desc: '1 materi 100%', test: () => S.subjects.some((s) => s.subs.length && subjProgress(s) >= 100) },
    { id: 'hours-10', ico: '⏱️', name: '10 Jam Fokus', desc: 'Total 10 jam', test: () => totalMinutes() >= 600 },
    { id: 'hours-50', ico: '🚀', name: '50 Jam Terbang', desc: 'Total 50 jam', test: () => totalMinutes() >= 3000 },
    { id: 'hours-100', ico: '💎', name: 'Seratus Jam', desc: 'Total 100 jam', test: () => totalMinutes() >= 6000 },
    { id: 'goal-week', ico: '🎯', name: 'Tepat Sasaran', desc: 'Capai target menit mingguan', test: () => weekHit() },
    { id: 'linker', ico: '🔗', name: 'Portofolio', desc: '5 link hasil belajar', test: () => S.logs.filter((l) => l.link).length + allSubs().filter((x) => (x.links || []).length).length >= 5 },
  ];
  function weekHit() {
    if (!S.targets.weeklyMinutes) return false;
    const weeks = {};
    S.logs.forEach((l) => { const k = weekKey(parseD(l.date)); weeks[k] = (weeks[k] || 0) + (+l.minutes || 0); });
    return Object.values(weeks).some((m) => m >= S.targets.weeklyMinutes);
  }

  // ================= Motivation =================
  const QUOTES = [
    ['Belajar bukan tentang menjadi lebih baik dari orang lain, tapi lebih baik dari dirimu kemarin.', 'Growza'],
    ['Pendidikan adalah senjata paling ampuh untuk mengubah dunia.', 'Nelson Mandela'],
    ['Sedikit demi sedikit, lama-lama menjadi bukit.', 'Pepatah'],
    ['Jangan hitung hari, buatlah hari-harimu berarti.', 'Muhammad Ali'],
    ['Kesuksesan adalah jumlah dari usaha kecil yang diulang hari demi hari.', 'Robert Collier'],
    ['Orang yang berhenti belajar adalah pemilik masa lalu. Orang yang terus belajar adalah pemilik masa depan.', 'Mario Teguh'],
    ['Investasi dalam ilmu pengetahuan memberikan bunga terbaik.', 'Benjamin Franklin'],
    ['Disiplin adalah jembatan antara tujuan dan pencapaian.', 'Jim Rohn'],
    ['Kamu tidak harus hebat untuk memulai, tapi harus memulai untuk menjadi hebat.', 'Zig Ziglar'],
    ['Ilmu itu lebih baik dari harta. Ilmu menjagamu, sedangkan harta harus kamu jaga.', 'Ali bin Abi Thalib'],
    ['Rahasia untuk maju adalah memulai.', 'Mark Twain'],
    ['Hidup itu seperti bersepeda. Untuk menjaga keseimbangan, kamu harus terus bergerak.', 'Albert Einstein'],
    ['Motivasi membuatmu memulai. Kebiasaan membuatmu terus berjalan.', 'Jim Ryun'],
    ['Satu jam fokus lebih berharga dari sehari penuh distraksi.', 'Growza'],
    ['Belajarlah seolah-olah kamu akan hidup selamanya.', 'Mahatma Gandhi'],
    ['Kegagalan hanyalah kesempatan untuk memulai lagi dengan lebih cerdas.', 'Henry Ford'],
    ['Pohon besar tumbuh dari benih kecil yang disiram setiap hari. 🌱', 'Growza'],
    ['Ketekunan bukanlah lari jarak jauh; itu adalah banyak lari pendek yang dilakukan satu demi satu.', 'Walter Elliot'],
    ['Apa yang kamu pelajari hari ini adalah kekuatanmu esok hari.', 'Growza'],
    ['Barang siapa bersungguh-sungguh, maka ia akan berhasil. (Man jadda wajada)', 'Pepatah Arab'],
    ['Lebih baik maju perlahan daripada diam di tempat.', 'Pepatah Tiongkok'],
    ['Jangan menunggu termotivasi. Mulailah, dan motivasi akan menyusul.', 'Growza'],
    ['Tidak ada kata terlambat untuk menjadi apa yang seharusnya kamu bisa.', 'George Eliot'],
    ['Otak itu seperti otot — semakin dilatih, semakin kuat. 💪', 'Growza'],
    ['Konsistensi mengalahkan intensitas.', 'Growza'],
  ];
  const dayIndex = () => Math.floor(new Date(new Date().getFullYear(), new Date().getMonth(), new Date().getDate()) / 864e5);
  const quote = () => QUOTES[(dayIndex() + (S.quoteOffset || 0)) % QUOTES.length];

  function greeting() {
    const h = new Date().getHours();
    if (h < 11) return 'Selamat pagi';
    if (h < 15) return 'Selamat siang';
    if (h < 18) return 'Selamat sore';
    return 'Selamat malam';
  }
  function moodMessage() {
    const st = streak();
    const todayMin = minutesOn(today());
    const goal = S.targets.dailyMinutes || 0;
    if (!S.subjects.length) return 'Ayo mulai perjalananmu! Tambahkan materi pertama yang ingin kamu kuasai. 🚀';
    if (todayMin >= goal && goal) return `Target harian tercapai (${fmtMin(todayMin)})! Kamu luar biasa hari ini 🎉`;
    if (todayMin > 0) return `Sudah ${fmtMin(todayMin)} hari ini. Sedikit lagi menuju target ${fmtMin(goal)} — gas terus! ⚡`;
    if (st >= 3) return `Streak ${st} hari 🔥 — jangan biarkan apinya padam hari ini!`;
    if (st > 0) return `Kemarin kamu belajar. Lanjutkan hari ini supaya streak-mu bertambah! 🔥`;
    return 'Hari ini belum ada catatan belajar. 15 menit saja sudah cukup untuk memulai! 💡';
  }
  const PRAISE = ['Mantap! 🔥', 'Keren banget! 🌟', 'Satu langkah lebih dekat! 🚀', 'Terus bertumbuh! 🌱', 'Otakmu makin tajam! 🧠', 'Konsisten itu kunci! 🔑'];
  const praise = () => PRAISE[Math.floor(Math.random() * PRAISE.length)];

  // ================= UI helpers =================
  function toast(msg, ms = 3200) {
    const t = document.createElement('div');
    t.className = 'toast';
    t.textContent = msg;
    $('#toasts').appendChild(t);
    setTimeout(() => { t.style.opacity = '0'; t.style.transition = 'opacity .3s'; setTimeout(() => t.remove(), 300); }, ms);
  }

  const modal = $('#modal');
  let modalSubmit = null;
  function openModal({ title, body, submitLabel = 'Simpan', onSubmit, extraFoot = '' }) {
    $('#modalTitle').textContent = title;
    $('#modalBody').innerHTML = body;
    $('#modalFoot').innerHTML = `${extraFoot}<button type="button" class="btn" data-close>Batal</button>${onSubmit ? `<button type="submit" class="btn primary">${esc(submitLabel)}</button>` : ''}`;
    modalSubmit = onSubmit;
    modal.showModal();
    const first = $('#modalBody input:not([type=hidden]):not([type=radio]):not([type=range]), #modalBody textarea, #modalBody select');
    if (first && window.matchMedia('(min-width: 821px)').matches) setTimeout(() => first.focus(), 50);
  }
  function closeModal() { modal.close(); modalSubmit = null; }
  $('#modalForm').addEventListener('submit', (e) => {
    e.preventDefault();
    if (!modalSubmit) return closeModal();
    const fd = new FormData(e.target);
    const ok = modalSubmit(fd, e.target);
    if (ok !== false) closeModal();
  });
  modal.addEventListener('click', (e) => { if (e.target === modal || e.target.closest('[data-close]')) closeModal(); });

  function confirmBox(msg, onYes, yesLabel = 'Hapus') {
    openModal({ title: 'Yakin?', body: `<p>${esc(msg)}</p>`, submitLabel: yesLabel, onSubmit: () => { onYes(); } });
  }

  // Confetti 🎉
  function confetti(n = 140) {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const c = $('#confetti'), ctx = c.getContext('2d');
    c.width = innerWidth; c.height = innerHeight;
    const colors = ['#6d5dfc', '#22c3a6', '#f5a524', '#ef4864', '#9b6cff', '#3bb4ff'];
    const ps = Array.from({ length: n }, () => ({
      x: innerWidth / 2 + (Math.random() - 0.5) * 200, y: innerHeight * 0.35,
      vx: (Math.random() - 0.5) * 16, vy: Math.random() * -14 - 4, r: Math.random() * 6 + 4,
      c: colors[(Math.random() * colors.length) | 0], a: Math.random() * Math.PI, va: (Math.random() - 0.5) * 0.3,
    }));
    let f = 0;
    (function tick() {
      ctx.clearRect(0, 0, c.width, c.height);
      ps.forEach((p) => {
        p.vy += 0.38; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.a += p.va;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a); ctx.fillStyle = p.c; ctx.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2); ctx.restore();
      });
      if (++f < 160) requestAnimationFrame(tick); else ctx.clearRect(0, 0, c.width, c.height);
    })();
  }

  function checkNewBadges() {
    const got = BADGES.filter((b) => b.test()).map((b) => b.id);
    const fresh = got.filter((id) => !S.seenBadges.includes(id));
    if (fresh.length) {
      S.seenBadges = got;
      save();
      fresh.forEach((id, i) => {
        const b = BADGES.find((x) => x.id === id);
        setTimeout(() => { toast(`🏅 Lencana baru: ${b.ico} ${b.name}!`, 4200); confetti(90); }, 400 + i * 900);
      });
    }
  }

  // ================= Theme =================
  function applyTheme() {
    const root = document.documentElement;
    if (S.theme === 'light' || S.theme === 'dark') root.dataset.theme = S.theme; else delete root.dataset.theme;
  }

  // ================= Navigation =================
  let currentView = 'dashboard';
  const HASH = { dashboard: 'beranda', subjects: 'materi', focus: 'fokus', calendar: 'kalender', journal: 'jurnal', settings: 'pengaturan' };
  function go(view) {
    currentView = view;
    $$('.nav-item').forEach((b) => b.classList.toggle('active', b.dataset.view === view));
    $$('.view').forEach((v) => v.classList.toggle('active', v.id === `view-${view}`));
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    try { history.replaceState(null, '', '#' + HASH[view]); } catch { /* ignore */ }
  }
  $$('.nav-item').forEach((b) => b.addEventListener('click', () => go(b.dataset.view)));

  // ================= Render: shared =================
  function ringHTML(p, cls = '', label = '') {
    return `<div class="ring ${cls}" style="--p:${p}"><span>${p}%${label ? `<small>${label}</small>` : ''}</span></div>`;
  }
  function barHTML(p, cls = '') { return `<div class="bar ${cls}"><i style="width:${clamp(p, 0, 100)}%"></i></div>`; }
  function emptyHTML(ico, title, text, btn = '') {
    return `<div class="empty"><div class="big">${ico}</div><h4>${esc(title)}</h4><div>${esc(text)}</div>${btn ? `<div style="margin-top:14px">${btn}</div>` : ''}</div>`;
  }
  function levelHTML() {
    const L = level();
    return `<div class="level-card">
      <div class="lv"><div class="lv-ico">${L.ico}</div><div><div class="lv-name">Lv.${L.n} ${esc(L.name)}</div><div class="lv-sub">${L.xp} XP${L.next ? ` · ${L.next - L.xp} XP lagi ke ${esc(L.nextName)}` : ' · Level maksimum!'}</div></div></div>
      ${barHTML(L.pct)}
    </div>`;
  }
  function deadlineItems() {
    const t = today();
    const items = [];
    S.subjects.forEach((s) => {
      if (s.deadline && subjProgress(s) < 100) items.push({ kind: 'deadline', date: s.deadline, title: s.name, sub: 'Tenggat materi pokok', subject: s });
      s.subs.forEach((x) => { if (x.target && x.progress < 100) items.push({ kind: 'target', date: x.target, title: x.name, sub: `${s.emoji} ${s.name} · ${x.progress}%`, subject: s, subId: x.id }); });
    });
    return items.map((i) => ({ ...i, days: diffDays(t, i.date) })).sort((a, b) => a.date.localeCompare(b.date));
  }
  function dueChip(days) {
    if (days < 0) return `<span class="chip danger">⏰ Lewat ${-days} hari</span>`;
    if (days === 0) return `<span class="chip danger">⏰ Hari ini</span>`;
    if (days === 1) return `<span class="chip warn">⏳ Besok</span>`;
    if (days <= 7) return `<span class="chip warn">⏳ ${days} hari lagi</span>`;
    return `<span class="chip">📅 ${days} hari lagi</span>`;
  }

  // ================= Render: Dashboard =================
  function renderDashboard() {
    const el = $('#view-dashboard');
    const name = S.profile.name ? `, ${esc(S.profile.name)}` : '';
    const [q, by] = quote();
    const prog = overallProgress();
    const st = streak();
    const subs = allSubs();
    const doneSubs = subs.filter((x) => x.progress >= 100).length;
    const L = level();

    const now = new Date();
    const ws = startOfWeek(now), we = addDays(ws, 6);
    const weekMin = minutesBetween(ymd(ws), ymd(we));
    const wTarget = S.targets.weeklyMinutes || 0;
    const wPct = wTarget ? Math.round((weekMin / wTarget) * 100) : 0;
    const wk = weekKey(now), mk = monthKey(now);
    const wGoals = S.goals.filter((g) => g.period === 'week' && g.key === wk);
    const mGoals = S.goals.filter((g) => g.period === 'month' && g.key === mk);
    const monthDone = subs.filter((x) => x.doneAt && x.doneAt.startsWith(mk)).length;
    const mTarget = S.targets.monthlySubs || 0;
    const mPct = mTarget ? Math.round((monthDone / mTarget) * 100) : 0;
    const monthMin = minutesBetween(`${mk}-01`, `${mk}-31`);

    // 7-day bars
    const days7 = Array.from({ length: 7 }, (_, i) => ymd(addDays(ws, i)));
    const max7 = Math.max(S.targets.dailyMinutes || 30, ...days7.map(minutesOn));
    const bars = days7.map((d, i) => {
      const m = minutesOn(d);
      return `<div class="col ${d === today() ? 'today' : ''}" title="${fmtDate(d)}: ${fmtMin(m)}">
        <span class="v">${m ? fmtMin(m) : ''}</span>
        <div class="b ${m ? '' : 'zero'}" style="height:${m ? Math.max(8, (m / max7) * 100) : 4}%"></div>
        <span class="lbl">${DOW_MON[i]}</span></div>`;
    }).join('');

    // heatmap: last 18 weeks
    const hStart = addDays(ws, -7 * 17);
    const cells = [];
    for (let i = 0; i < 18 * 7; i++) {
      const d = ymd(addDays(hStart, i));
      const m = minutesOn(d);
      const lv = !m ? '' : m < 20 ? 'l1' : m < 45 ? 'l2' : m < 90 ? 'l3' : 'l4';
      cells.push(d > today() ? '<i style="visibility:hidden"></i>' : `<i class="${lv}" title="${fmtDate(d)}: ${fmtMin(m)}"></i>`);
    }

    const due = deadlineItems().filter((i) => i.days <= 7).slice(0, 6);
    const recent = [...S.logs].sort((a, b) => (b.date + b.created).localeCompare(a.date + a.created)).slice(0, 4);
    const subjSorted = [...S.subjects].sort((a, b) => subjProgress(b) - subjProgress(a));
    const goalLi = (g) => `<label class="goal ${g.done ? 'done' : ''}"><input type="checkbox" data-act="toggle-goal" data-id="${g.id}" ${g.done ? 'checked' : ''}/><span class="g-title">${esc(g.title)}</span></label>`;

    el.innerHTML = `
      <div class="hero">
        <div>
          <div style="opacity:.85;font-weight:600">${fmtDate(today())}</div>
          <h1>${greeting()}${name}! 👋</h1>
          <div style="margin-top:8px;font-weight:600;opacity:.95">${esc(moodMessage())}</div>
          <p class="quote">“${esc(q)}”</p>
          <div class="quote-by">— ${esc(by)}</div>
          <div class="hero-actions">
            <button class="btn white" data-act="new-log">✍️ Catat Belajar Hari Ini</button>
            <button class="btn ghost" data-act="next-quote">💡 Motivasi lain</button>
          </div>
        </div>
        ${ringHTML(prog, '', 'total progres')}
      </div>
      ${quickLogHTML()}

      <div class="grid grid-4" style="margin-bottom:18px">
        <div class="card stat"><div class="stat-ico t-orange">🔥</div><div><div class="val">${st} hari</div><div class="lbl">Streak · terbaik ${bestStreak()}</div></div></div>
        <div class="card stat"><div class="stat-ico t-purple">⏱️</div><div><div class="val">${fmtMin(totalMinutes())}</div><div class="lbl">Total waktu belajar</div></div></div>
        <div class="card stat"><div class="stat-ico t-green">✅</div><div><div class="val">${doneSubs}/${subs.length}</div><div class="lbl">Sub materi tuntas</div></div></div>
        <div class="card stat"><div class="stat-ico t-pink">${L.ico}</div><div><div class="val">Lv.${L.n}</div><div class="lbl">${esc(L.name)} · ${L.xp} XP</div></div></div>
      </div>

      <div class="grid grid-2" style="margin-bottom:18px">
        <div class="card">
          <div class="card-head"><h3>🎯 Target Minggu Ini</h3><span class="muted small">${fmtShort(ymd(ws))} – ${fmtShort(ymd(we))}</span></div>
          <div style="display:flex;justify-content:space-between;font-weight:700;margin-bottom:6px"><span>${fmtMin(weekMin)} <span class="muted small">/ ${fmtMin(wTarget)}</span></span><span style="color:var(--primary)">${Math.min(wPct, 999)}%</span></div>
          ${barHTML(wPct, wPct >= 100 ? 'ok' : '')}
          <div class="muted small" style="margin:6px 0 12px">${wPct >= 100 ? '🎉 Target menit mingguan tercapai!' : `Sisa ${fmtMin(Math.max(0, wTarget - weekMin))} lagi. Kamu pasti bisa!`}</div>
          <div class="list">${wGoals.map(goalLi).join('') || '<div class="muted small">Belum ada target mingguan.</div>'}</div>
          <div style="margin-top:12px"><button class="btn sm" data-act="new-goal" data-period="week" data-key="${wk}">＋ Target mingguan</button></div>
        </div>
        <div class="card">
          <div class="card-head"><h3>🗓️ Target Bulan ${MONTHS[now.getMonth()]}</h3><span class="muted small">${fmtMin(monthMin)} belajar</span></div>
          <div style="display:flex;justify-content:space-between;font-weight:700;margin-bottom:6px"><span>${monthDone} <span class="muted small">/ ${mTarget} sub materi tuntas</span></span><span style="color:var(--primary)">${Math.min(mPct, 999)}%</span></div>
          ${barHTML(mPct, mPct >= 100 ? 'ok' : '')}
          <div class="muted small" style="margin:6px 0 12px">${mPct >= 100 ? '🏆 Target bulanan tercapai!' : `${Math.max(0, mTarget - monthDone)} sub materi lagi untuk mencapai target bulan ini.`}</div>
          <div class="list">${mGoals.map(goalLi).join('') || '<div class="muted small">Belum ada target bulanan.</div>'}</div>
          <div style="margin-top:12px"><button class="btn sm" data-act="new-goal" data-period="month" data-key="${mk}">＋ Target bulanan</button></div>
        </div>
      </div>

      <div class="grid grid-3" style="margin-bottom:18px">
        <div class="card span-2">
          <div class="card-head"><h3>📈 Aktivitas Minggu Ini</h3><span class="muted small">Target harian ${fmtMin(S.targets.dailyMinutes)}</span></div>
          <div class="week-bars">${bars}</div>
          <h3 style="margin-top:20px">🌿 Jejak Konsistensi <span class="muted small" style="font-weight:500">(18 minggu terakhir)</span></h3>
          <div class="heat">${cells.join('')}</div>
        </div>
        <div class="card">
          <h3>⏰ Mendekati Tenggat</h3>
          <div class="list">${due.length ? due.map((i) => `
            <div class="item" style="--c:${i.subject.color}"><span class="dot"></span><div class="body">
              <div class="title">${esc(i.title)}</div><div class="meta">${esc(i.sub)}</div>
              <div style="margin-top:6px">${dueChip(i.days)}</div></div></div>`).join('')
            : emptyHTML('🧘', 'Aman!', 'Tidak ada tenggat dalam 7 hari ke depan.')}</div>
        </div>
      </div>

      <div class="grid grid-3" style="margin-bottom:18px">
        <div class="card span-2">
          <div class="card-head"><h3>📚 Progres per Materi</h3><button class="btn sm" data-act="goto" data-view="subjects">Lihat semua →</button></div>
          <div class="list">${subjSorted.length ? subjSorted.map((s) => {
            const p = subjProgress(s);
            return `<div class="item" style="--c:${s.color};align-items:center"><div class="subject-emoji" style="--c:${s.color};width:40px;height:40px;font-size:1.2rem">${esc(s.emoji)}</div>
              <div class="body"><div style="display:flex;justify-content:space-between;gap:8px"><span class="title">${esc(s.name)}</span><strong style="color:var(--primary)">${p}%</strong></div>
              <div style="margin-top:6px">${barHTML(p, p >= 100 ? 'ok thin' : 'thin')}</div>
              <div class="meta" style="margin-top:4px">${s.subs.filter((x) => x.progress >= 100).length}/${s.subs.length} sub materi selesai</div></div></div>`;
          }).join('') : emptyHTML('🌱', 'Belum ada materi', 'Tambahkan materi pokok pertamamu untuk mulai memantau progres.', '<button class="btn primary" data-act="new-subject">＋ Tambah Materi</button> <button class="btn" data-act="sample">✨ Coba data contoh</button>')}</div>
        </div>
        <div class="card">
          <h3>🧭 Level Kamu</h3>
          ${levelHTML()}
          <div class="tip" style="margin-top:14px">💡 <strong>Tips:</strong> ${esc(tipOfDay())}</div>
        </div>
      </div>

      <div class="grid grid-2">
        <div class="card">
          <div class="card-head"><h3>🏅 Lencana Prestasi</h3><span class="muted small">${BADGES.filter((b) => b.test()).length}/${BADGES.length}</span></div>
          <div class="badges">${BADGES.map((b) => `<div class="badge ${b.test() ? 'got' : ''}" title="${esc(b.desc)}"><div class="b-ico">${b.ico}</div><div class="b-name">${esc(b.name)}</div><div class="b-desc">${esc(b.desc)}</div></div>`).join('')}</div>
        </div>
        <div class="card">
          <div class="card-head"><h3>📝 Jurnal Terakhir</h3><button class="btn sm" data-act="goto" data-view="journal">Semua →</button></div>
          <div class="list">${recent.length ? recent.map(logItemHTML).join('') : emptyHTML('📓', 'Jurnal masih kosong', 'Catat apa yang kamu pelajari hari ini.', '<button class="btn primary" data-act="new-log">✍️ Catat Sekarang</button>')}</div>
        </div>
      </div>`;
  }

  const TIPS = [
    'Gunakan teknik Pomodoro: 25 menit fokus, 5 menit istirahat.',
    'Jelaskan ulang materi dengan kata-katamu sendiri (Teknik Feynman).',
    'Ulangi materi setelah 1 hari, 3 hari, lalu 7 hari agar menempel lebih lama.',
    'Pecah materi besar jadi sub materi kecil — lebih mudah dicapai dan memotivasi.',
    'Simpan link hasil belajarmu sebagai portofolio. Suatu hari itu berharga!',
    'Belajar di jam yang sama setiap hari membentuk kebiasaan otomatis.',
    'Matikan notifikasi HP saat sesi belajar untuk fokus maksimal.',
    'Tidur cukup membantu otak menyimpan apa yang kamu pelajari.',
    'Praktik langsung > hanya menonton. Buat proyek kecil dari materi yang dipelajari.',
    'Rayakan kemajuan kecil. Setiap persen itu berarti!',
  ];
  const tipOfDay = () => TIPS[dayIndex() % TIPS.length];

  function logItemHTML(l) {
    const s = subjectById(l.subjectId);
    const sub = s && s.subs.find((x) => x.id === l.subId);
    const link = safeUrl(l.link);
    return `<div class="item" style="--c:${s ? s.color : 'var(--muted)'}"><span class="dot"></span><div class="body">
      <div style="display:flex;justify-content:space-between;gap:8px;align-items:start">
        <div><div class="title">${s ? `${esc(s.emoji)} ${esc(s.name)}` : 'Belajar umum'}${sub ? ` <span class="muted">› ${esc(sub.name)}</span>` : ''}</div>
        <div class="meta">${fmtDate(l.date)} · ${fmtMin(l.minutes)}</div></div>
        <div class="sub-actions"><button class="icon-btn" data-act="edit-log" data-id="${l.id}" title="Ubah">✏️</button><button class="icon-btn" data-act="del-log" data-id="${l.id}" title="Hapus">🗑️</button></div>
      </div>
      ${l.notes ? `<p>${esc(l.notes)}</p>` : ''}
      ${link ? `<div style="margin-top:8px"><a class="link-chip" href="${esc(link)}" target="_blank" rel="noopener noreferrer">🔗 ${esc(hostOf(link))}</a></div>` : ''}
    </div></div>`;
  }

  // ================= Render: Subjects =================
  let subjFilter = 'all';
  let subjSearch = '';
  function renderSubjects() {
    const el = $('#view-subjects');
    const t = today();
    let list = S.subjects.filter((s) => {
      const p = subjProgress(s);
      if (subjFilter === 'active' && (p >= 100 || p === 0)) return false;
      if (subjFilter === 'done' && p < 100) return false;
      if (subjFilter === 'todo' && p > 0) return false;
      if (subjSearch) {
        const q = subjSearch.toLowerCase();
        return s.name.toLowerCase().includes(q) || s.subs.some((x) => x.name.toLowerCase().includes(q));
      }
      return true;
    });
    const f = (k, l) => `<button class="filter ${subjFilter === k ? 'active' : ''}" data-act="subj-filter" data-k="${k}">${l}</button>`;
    el.innerHTML = `
      <div class="page-head">
        <div><h1>📚 Materi Pokok</h1><p>Pecah tujuan besarmu menjadi langkah kecil yang bisa dicapai.</p></div>
        <button class="btn primary" data-act="new-subject">＋ Materi Baru</button>
      </div>
      <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;justify-content:space-between;margin-bottom:18px">
        <div class="filters">${f('all', 'Semua')}${f('active', 'Sedang berjalan')}${f('todo', 'Belum mulai')}${f('done', 'Selesai 🏆')}</div>
        <input class="input" id="subjSearch" placeholder="🔍 Cari materi / sub materi…" value="${esc(subjSearch)}" style="max-width:280px" />
      </div>
      ${list.length ? `<div class="grid grid-2">${list.map((s) => subjectCardHTML(s, t)).join('')}</div>`
        : S.subjects.length ? emptyHTML('🔍', 'Tidak ditemukan', 'Coba filter atau kata kunci lain.')
          : `<div class="card">${emptyHTML('🌱', 'Mulai dari satu materi', 'Contoh: "Belajar Python", "UI/UX Design", "TOEFL 550". Lalu tambahkan sub materinya.', '<button class="btn primary" data-act="new-subject">＋ Tambah Materi Pertama</button> <button class="btn" data-act="sample">✨ Coba data contoh</button>')}</div>`}`;
    const inp = $('#subjSearch');
    inp.addEventListener('input', () => { subjSearch = inp.value; const pos = inp.selectionStart; renderSubjects(); const n = $('#subjSearch'); n.focus(); n.setSelectionRange(pos, pos); });
  }
  function subjectCardHTML(s, t) {
    const p = subjProgress(s);
    const done = s.subs.filter((x) => x.progress >= 100).length;
    const mins = S.logs.filter((l) => l.subjectId === s.id).reduce((a, l) => a + (+l.minutes || 0), 0);
    const dl = s.deadline ? (p >= 100 ? '<span class="chip ok">🏆 Selesai</span>' : dueChip(diffDays(t, s.deadline)).replace('</span>', ` · ${fmtShort(s.deadline)}</span>`)) : '';
    return `<div class="card subject-card" style="--c:${s.color}">
      <div class="subject-top">
        <div class="subject-emoji">${esc(s.emoji)}</div>
        <div style="flex:1;min-width:0"><h3>${esc(s.name)}</h3>${s.desc ? `<div class="muted small" style="overflow-wrap:anywhere">${esc(s.desc)}</div>` : ''}</div>
        ${ringHTML(p, 'sm')}
      </div>
      <div class="subject-meta">
        <span class="chip">📌 ${done}/${s.subs.length} sub selesai</span>
        <span class="chip">⏱️ ${fmtMin(mins)}</span>
        ${dl}
      </div>
      ${linkChips(s.links)}
      <div class="subs">${s.subs.map((x) => subHTML(s, x, t)).join('') || '<div class="muted small">Belum ada sub materi. Tambahkan langkah-langkah kecilnya ⬇️</div>'}</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:auto">
        <button class="btn sm primary" data-act="new-sub" data-sid="${s.id}">＋ Sub materi</button>
        <button class="btn sm" data-act="new-log" data-sid="${s.id}">✍️ Catat belajar</button>
        <span style="flex:1"></span>
        <button class="icon-btn" data-act="edit-subject" data-sid="${s.id}" title="Ubah materi">✏️</button>
        <button class="icon-btn" data-act="del-subject" data-sid="${s.id}" title="Hapus materi">🗑️</button>
      </div>
    </div>`;
  }
  function subHTML(s, x, t) {
    const done = x.progress >= 100;
    return `<div class="sub ${done ? 'done' : ''}">
      <button class="sub-check" data-act="toggle-sub" data-sid="${s.id}" data-id="${x.id}" title="${done ? 'Tandai belum selesai' : 'Tandai selesai'}">${done ? '✓' : ''}</button>
      <div style="min-width:0">
        <div class="sub-name">${esc(x.name)}</div>
        <div class="sub-info">
          ${x.target ? (done ? `<span class="chip ok">✓ ${x.doneAt ? fmtShort(x.doneAt) : 'Selesai'}</span>` : dueChip(diffDays(t, x.target)).replace('</span>', ` · ${fmtShort(x.target)}</span>`)) : ''}
          ${(x.links || []).map((l) => `<a class="link-chip" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer" title="${esc(l.url)}">🔗 ${esc(l.title)}</a>`).join('')}
        </div>
        ${x.notes ? `<div class="muted small" style="margin-top:4px;overflow-wrap:anywhere">${esc(x.notes)}</div>` : ''}
        ${barHTML(x.progress, (done ? 'ok ' : '') + 'thin')}
      </div>
      <div style="display:flex;flex-direction:column;align-items:end;gap:2px">
        <button class="sub-pct icon-btn" style="width:auto;padding:0 6px" data-act="quick-progress" data-sid="${s.id}" data-id="${x.id}" title="Ubah progres">${x.progress}%</button>
        <div class="sub-actions">
          <button class="icon-btn" data-act="edit-sub" data-sid="${s.id}" data-id="${x.id}" title="Ubah">✏️</button>
          <button class="icon-btn" data-act="del-sub" data-sid="${s.id}" data-id="${x.id}" title="Hapus">🗑️</button>
        </div>
      </div>
    </div>`;
  }

  // ================= Render: Calendar =================
  let calCursor = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  let calSelected = today();
  let goalTab = 'week';
  function eventsByDate() {
    const map = {};
    const add = (d, e) => { (map[d] = map[d] || []).push(e); };
    S.logs.forEach((l) => { const s = subjectById(l.subjectId); add(l.date, { kind: 'log', title: `${s ? s.emoji + ' ' + s.name : 'Belajar'} · ${fmtMin(l.minutes)}`, log: l }); });
    S.subjects.forEach((s) => {
      if (s.deadline) add(s.deadline, { kind: 'deadline', title: `🏁 ${s.name}`, subject: s });
      s.subs.forEach((x) => { if (x.target) add(x.target, { kind: 'target', title: `${x.progress >= 100 ? '✓ ' : '🎯 '}${x.name}`, subject: s, sub: x }); });
    });
    return map;
  }
  function renderCalendar() {
    const el = $('#view-calendar');
    const y = calCursor.getFullYear(), m = calCursor.getMonth();
    const first = new Date(y, m, 1);
    const start = startOfWeek(first);
    const ev = eventsByDate();
    const studied = logDates();
    const t = today();
    let cells = DOW_MON.map((d) => `<div class="cal-dow">${d}</div>`).join('');
    for (let i = 0; i < 42; i++) {
      const d = addDays(start, i);
      if (i >= 35 && d.getMonth() !== m) break;
      const ds = ymd(d);
      const es = ev[ds] || [];
      const cls = ['cal-day', d.getMonth() !== m && 'other', ds === t && 'today', ds === calSelected && 'selected', studied.has(ds) && 'studied'].filter(Boolean).join(' ');
      cells += `<button class="${cls}" data-act="cal-pick" data-d="${ds}" aria-label="${fmtDate(ds)}">
        <span class="n">${d.getDate()}</span>
        ${es.slice(0, 3).map((e) => `<span class="cal-ev ev-${e.kind}">${esc(e.title)}</span>`).join('')}
        ${es.length > 3 ? `<span class="muted" style="font-size:.66rem">+${es.length - 3} lagi</span>` : ''}
        <span class="evdots">${es.slice(0, 5).map((e) => `<b class="d-${e.kind}"></b>`).join('')}</span>
      </button>`;
    }

    const selEv = ev[calSelected] || [];
    const selDate = parseD(calSelected);
    const ws = startOfWeek(selDate), we = addDays(ws, 6);
    const wk = weekKey(selDate);
    const mk = monthKey(calCursor);
    const goals = goalTab === 'week' ? S.goals.filter((g) => g.period === 'week' && g.key === wk) : S.goals.filter((g) => g.period === 'month' && g.key === mk);
    const gDone = goals.filter((g) => g.done).length;
    const wMin = minutesBetween(ymd(ws), ymd(we));
    const mMin = minutesBetween(`${mk}-01`, `${mk}-31`);
    const mDone = allSubs().filter((x) => x.doneAt && x.doneAt.startsWith(mk)).length;

    el.innerHTML = `
      <div class="page-head">
        <div><h1>🗓️ Kalender & Target</h1><p>Rencanakan target per minggu & per bulan, lihat jejak belajarmu.</p></div>
        <button class="btn" data-act="ics">📅 Tambahkan ke Google/Apple Calendar</button>
      </div>
      <div class="cal-wrap">
        <div class="card">
          <div class="cal-head">
            <button class="icon-btn" data-act="cal-prev" aria-label="Bulan sebelumnya">◀</button>
            <h3>${MONTHS[m]} ${y}</h3>
            <div style="display:flex;gap:4px"><button class="btn sm" data-act="cal-today">Hari ini</button><button class="icon-btn" data-act="cal-next" aria-label="Bulan berikutnya">▶</button></div>
          </div>
          <div class="cal-grid">${cells}</div>
          <div class="legend"><span><i style="background:var(--accent)"></i>Sesi belajar</span><span><i style="background:var(--warn)"></i>Target sub materi</span><span><i style="background:var(--danger)"></i>Tenggat materi</span><span>🔥 hari kamu belajar</span></div>
        </div>
        <div class="grid">
          <div class="card">
            <div class="card-head"><h3>📍 ${fmtDate(calSelected)}</h3><button class="btn sm" data-act="new-log" data-date="${calSelected}">＋ Catat</button></div>
            <div class="list">${selEv.length ? selEv.map((e) => `
              <div class="item" style="--c:${e.kind === 'log' ? 'var(--accent)' : e.kind === 'target' ? 'var(--warn)' : 'var(--danger)'}"><span class="dot"></span><div class="body">
                <div class="title">${esc(e.title)}</div>
                <div class="meta">${e.kind === 'log' ? (e.log.notes ? esc(e.log.notes) : 'Sesi belajar') : e.kind === 'target' ? `Target sub materi · ${esc(e.subject.name)} · ${e.sub.progress}%` : `Tenggat materi pokok · ${subjProgress(e.subject)}%`}</div>
              </div></div>`).join('') : `<div class="muted small">Tidak ada aktivitas atau target pada tanggal ini.</div>`}</div>
          </div>
          <div class="card">
            <div class="card-head">
              <h3>🎯 Target</h3>
              <div class="tabs"><button class="${goalTab === 'week' ? 'active' : ''}" data-act="goal-tab" data-k="week">Mingguan</button><button class="${goalTab === 'month' ? 'active' : ''}" data-act="goal-tab" data-k="month">Bulanan</button></div>
            </div>
            <div class="muted small" style="margin-bottom:10px">${goalTab === 'week' ? `Minggu ${fmtShort(ymd(ws))} – ${fmtShort(ymd(we))} · belajar ${fmtMin(wMin)} / ${fmtMin(S.targets.weeklyMinutes)}` : `${MONTHS[m]} ${y} · belajar ${fmtMin(mMin)} · ${mDone}/${S.targets.monthlySubs} sub materi tuntas`}</div>
            ${goalTab === 'week' ? barHTML(S.targets.weeklyMinutes ? (wMin / S.targets.weeklyMinutes) * 100 : 0) : barHTML(S.targets.monthlySubs ? (mDone / S.targets.monthlySubs) * 100 : 0)}
            <div style="margin:14px 0 8px;font-weight:700;font-size:.9rem">Checklist target ${goals.length ? `<span class="muted">(${gDone}/${goals.length})</span>` : ''}</div>
            <div class="list">${goals.map((g) => {
              const s = g.subjectId && subjectById(g.subjectId);
              return `<div class="goal ${g.done ? 'done' : ''}"><input type="checkbox" data-act="toggle-goal" data-id="${g.id}" ${g.done ? 'checked' : ''} aria-label="Selesai"/><span class="g-title">${esc(g.title)}${s ? ` <span class="chip">${esc(s.emoji)} ${esc(s.name)}</span>` : ''}</span><button class="icon-btn" data-act="del-goal" data-id="${g.id}" title="Hapus">🗑️</button></div>`;
            }).join('') || '<div class="muted small">Belum ada target. Tulis apa yang ingin kamu capai!</div>'}</div>
            <div style="margin-top:12px"><button class="btn sm primary" data-act="new-goal" data-period="${goalTab}" data-key="${goalTab === 'week' ? wk : mk}">＋ Tambah target ${goalTab === 'week' ? 'mingguan' : 'bulanan'}</button></div>
          </div>
        </div>
      </div>`;
  }

  // ================= Render: Journal =================
  let journalFilter = '';
  function renderJournal() {
    const el = $('#view-journal');
    const logs = [...S.logs].filter((l) => !journalFilter || l.subjectId === journalFilter)
      .sort((a, b) => (b.date + (b.created || '')).localeCompare(a.date + (a.created || '')));
    const groups = {};
    logs.forEach((l) => { (groups[l.date] = groups[l.date] || []).push(l); });
    const total = logs.reduce((a, l) => a + (+l.minutes || 0), 0);
    el.innerHTML = `
      <div class="page-head">
        <div><h1>📝 Jurnal & Statistik</h1><p>Catatan harian: apa yang dipelajari, berapa lama, dan hasilnya.</p></div>
        <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center">
          <div class="tabs"><button class="${journalTab === 'log' ? 'active' : ''}" data-act="journal-tab" data-k="log">📝 Catatan</button><button class="${journalTab === 'stats' ? 'active' : ''}" data-act="journal-tab" data-k="stats">📊 Statistik</button></div>
          <button class="btn primary" data-act="new-log">✍️ Catat Sesi</button>
        </div>
      </div>
      ${journalTab === 'stats' ? statsHTML() : `
      <div class="grid grid-3" style="margin-bottom:18px">
        <div class="card stat"><div class="stat-ico t-purple">📓</div><div><div class="val">${logs.length}</div><div class="lbl">Sesi tercatat</div></div></div>
        <div class="card stat"><div class="stat-ico t-green">⏱️</div><div><div class="val">${fmtMin(total)}</div><div class="lbl">Total durasi</div></div></div>
        <div class="card stat"><div class="stat-ico t-orange">📊</div><div><div class="val">${logs.length ? fmtMin(total / Object.keys(groups).length) : '0 mnt'}</div><div class="lbl">Rata-rata per hari aktif</div></div></div>
      </div>
      <div style="margin-bottom:14px;max-width:320px">
        <select class="input" id="journalFilter"><option value="">Semua materi</option>${S.subjects.map((s) => `<option value="${s.id}" ${journalFilter === s.id ? 'selected' : ''}>${esc(s.emoji)} ${esc(s.name)}</option>`).join('')}</select>
      </div>
      ${logs.length ? Object.entries(groups).map(([d, ls]) => `
        <div style="margin-bottom:18px">
          <div style="display:flex;justify-content:space-between;align-items:center;margin:0 4px 8px"><strong>${fmtDate(d)}</strong><span class="chip">⏱️ ${fmtMin(ls.reduce((a, l) => a + (+l.minutes || 0), 0))}</span></div>
          <div class="list">${ls.map(logItemHTML).join('')}</div>
        </div>`).join('') : `<div class="card">${emptyHTML('📓', 'Belum ada catatan', 'Setiap sesi belajar yang dicatat menambah XP & menjaga streak-mu 🔥', '<button class="btn primary" data-act="new-log">✍️ Catat Sesi Pertama</button>')}</div>`}`}`;
    const jf = $('#journalFilter');
    if (jf) jf.addEventListener('change', (e) => { journalFilter = e.target.value; renderJournal(); });
  }

  // ================= Render: Settings =================
  function renderSettings() {
    const el = $('#view-settings');
    const R = S.reminder;
    const perm = NATIVE ? (NATIVE.notificationsAllowed() ? 'granted' : 'default') : 'Notification' in window ? Notification.permission : 'unsupported';
    const permTxt = { granted: '✅ Diizinkan', denied: '⛔ Diblokir (ubah di pengaturan browser)', default: '❔ Belum diizinkan', unsupported: '⚠️ Browser tidak mendukung' }[perm];
    el.innerHTML = `
      <div class="page-head"><div><h1>⚙️ Pengaturan</h1><p>Atur profil, target, pengingat, dan data.</p></div></div>
      <div class="grid grid-2">
        <form class="card" id="setProfile">
          <h3>👤 Profil & Tampilan</h3>
          <div class="field"><label for="sName">Nama panggilan</label><input class="input" id="sName" name="name" value="${esc(S.profile.name)}" placeholder="mis. Riska" /></div>
          <div class="field"><label for="sTheme">Tema</label><select class="input" id="sTheme" name="theme">
            <option value="system" ${S.theme === 'system' ? 'selected' : ''}>Ikuti sistem</option>
            <option value="light" ${S.theme === 'light' ? 'selected' : ''}>☀️ Terang</option>
            <option value="dark" ${S.theme === 'dark' ? 'selected' : ''}>🌙 Gelap</option></select></div>
          <h3 style="margin-top:20px">🎯 Target Belajar</h3>
          <div class="row">
            <div class="field"><label for="sDaily">Menit per hari</label><input class="input" type="number" min="0" step="5" id="sDaily" name="daily" value="${S.targets.dailyMinutes}" /></div>
            <div class="field"><label for="sWeekly">Menit per minggu</label><input class="input" type="number" min="0" step="15" id="sWeekly" name="weekly" value="${S.targets.weeklyMinutes}" /></div>
          </div>
          <div class="field"><label for="sMonthly">Sub materi tuntas per bulan</label><input class="input" type="number" min="0" id="sMonthly" name="monthly" value="${S.targets.monthlySubs}" /></div>
          <button class="btn primary" type="submit">Simpan</button>
        </form>

        <form class="card" id="setReminder">
          <h3>🔔 Pengingat Belajar</h3>
          <div class="settings-row"><div class="s-txt"><strong>Aktifkan pengingat</strong><span>Muncul jika kamu belum mencatat belajar di hari itu setelah jam yang ditentukan.</span></div>
            <label class="switch"><input type="checkbox" name="enabled" ${R.enabled ? 'checked' : ''}/><span></span></label></div>
          <div class="field" style="margin-top:12px"><label for="rTime">Jam pengingat</label><input class="input" type="time" id="rTime" name="time" value="${esc(R.time)}" style="max-width:160px" /></div>
          <div class="field"><label>Hari</label><div class="days">${DOW_MON.map((d, i) => { const v = (i + 1) % 7; return `<label><input type="checkbox" name="days" value="${v}" ${R.days.includes(v) ? 'checked' : ''}/><span>${d}</span></label>`; }).join('')}</div></div>
          <div class="settings-row"><div class="s-txt"><strong>Notifikasi${NATIVE ? '' : ' browser'}</strong><span>${permTxt}</span></div>
            <div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="btn sm" data-act="notif-perm">Izinkan</button><button type="button" class="btn sm" data-act="notif-test">Tes</button></div></div>
          <div class="tip" style="margin:10px 0 14px">${NATIVE ? '📱 Pengingat & tenggat dikirim sebagai notifikasi HP walau Growza sedang ditutup. Kamu juga bisa menambahkannya ke Google Calendar.' : '📅 <strong>Pengingat paling andal:</strong> notifikasi browser hanya muncul saat Growza terbuka (atau terpasang sebagai aplikasi). Agar tetap diingatkan walau aplikasi ditutup, ekspor pengingat harian + semua target ke Google Calendar / Apple Calendar.'}
            <div style="margin-top:10px"><button type="button" class="btn sm" data-act="ics">📅 Tambahkan ke kalender</button></div></div>
          <button class="btn primary" type="submit">Simpan pengingat</button>
        </form>

        ${syncCardHTML()}
        <div class="card span-2">
          <h3>💾 Data</h3>
          <div class="settings-row"><div class="s-txt"><strong>Cadangkan data</strong><span>Data disimpan di browser ini. Unduh cadangan secara berkala agar aman / pindah perangkat.</span></div><button class="btn" data-act="export">⬇️ Ekspor JSON</button></div>
          <div class="settings-row"><div class="s-txt"><strong>Pulihkan data</strong><span>Impor file cadangan Growza (.json). Data sekarang akan diganti.</span></div><div style="display:flex;gap:8px;flex-wrap:wrap"><label class="btn">⬆️ Impor file<input type="file" id="importFile" accept="application/json,.json" hidden /></label><button class="btn" data-act="import-paste">📋 Tempel teks</button></div></div>
          <div class="settings-row"><div class="s-txt"><strong>Data contoh</strong><span>Tambahkan contoh materi & jurnal untuk melihat cara kerja aplikasi.</span></div><button class="btn" data-act="sample">✨ Isi contoh</button></div>
          <div class="settings-row"><div class="s-txt"><strong>Hapus semua data</strong><span>Tidak bisa dibatalkan. Ekspor dulu jika perlu.</span></div><button class="btn danger" data-act="reset">🗑️ Reset</button></div>
        </div>
      </div>`;

    $('#setProfile').addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      S.profile.name = String(fd.get('name') || '').trim().slice(0, 40);
      S.theme = fd.get('theme');
      S.targets.dailyMinutes = Math.max(0, parseInt(fd.get('daily'), 10) || 0);
      S.targets.weeklyMinutes = Math.max(0, parseInt(fd.get('weekly'), 10) || 0);
      S.targets.monthlySubs = Math.max(0, parseInt(fd.get('monthly'), 10) || 0);
      applyTheme(); commit(); toast('✅ Pengaturan disimpan');
    });
    $('#setReminder').addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      S.reminder.enabled = fd.get('enabled') === 'on';
      S.reminder.time = fd.get('time') || '19:00';
      S.reminder.days = fd.getAll('days').map(Number);
      S.reminder.lastNotified = '';
      commit(); toast('🔔 Pengingat disimpan');
      if (S.reminder.enabled && 'Notification' in window && Notification.permission === 'default') askPermission();
    });
    $('#importFile').addEventListener('change', importData);
    const sf = $('#syncForm');
    if (sf) sf.addEventListener('submit', (e) => {
      e.preventDefault();
      const tok = String(new FormData(sf).get('token') || '').trim();
      if (!/^(ghp_|github_pat_|gho_)[A-Za-z0-9_]{20,}$/.test(tok)) { toast('⚠️ Token tidak dikenali. Salin token yang diawali ghp_', 4500); return; }
      S.sync = { token: tok, gistId: '', last: 0 };
      save(); renderSettings(); syncNow(true);
    });
  }

  // ================= Render orchestration =================
  function renderNavLevel() { $('#navLevel').innerHTML = levelHTML(); }
  function render() {
    renderNavLevel();
    renderBanner();
    ({ dashboard: renderDashboard, subjects: renderSubjects, focus: renderFocus, calendar: renderCalendar, journal: renderJournal, settings: renderSettings })[currentView]();
  }
  function commit() { stampChanges(); save(); render(); checkNewBadges(); scheduleSync(); }

  // ================= Forms =================
  const COLORS = ['#6d5dfc', '#22c3a6', '#f5a524', '#ef4864', '#3bb4ff', '#b05cf6', '#ff7a45', '#18b47b'];
  const EMOJIS = ['📘', '💻', '🎨', '🧠', '🗣️', '📊', '🧪', '🎵', '📐', '🌍', '✍️', '🚀', '📈', '🧩', '🎯', '📷'];

  function subjectForm(s) {
    const isEdit = !!s;
    s = s || { name: '', emoji: EMOJIS[S.subjects.length % EMOJIS.length], color: COLORS[S.subjects.length % COLORS.length], desc: '', deadline: '', links: [] };
    openModal({
      title: isEdit ? '✏️ Ubah Materi Pokok' : '📚 Materi Pokok Baru',
      submitLabel: isEdit ? 'Simpan' : 'Tambah Materi',
      body: `
        <div class="field"><label for="fName">Nama materi / project *</label><input class="input" id="fName" name="name" required maxlength="80" value="${esc(s.name)}" placeholder="mis. Belajar Data Analysis" /></div>
        <div class="field"><label>Ikon</label><div class="emoji-pick">${EMOJIS.map((e) => `<label><input type="radio" name="emoji" value="${e}" ${e === s.emoji ? 'checked' : ''}/><span>${e}</span></label>`).join('')}</div></div>
        <div class="field"><label>Warna</label><div class="swatches">${COLORS.map((c) => `<label><input type="radio" name="color" value="${c}" ${c === s.color ? 'checked' : ''}/><span style="background:${c}"></span></label>`).join('')}</div></div>
        <div class="field"><label for="fDesc">Deskripsi / tujuan</label><textarea class="input" id="fDesc" name="desc" maxlength="300" placeholder="Kenapa kamu ingin mempelajari ini?">${esc(s.desc)}</textarea></div>
        <div class="field"><label for="fDl">Target selesai</label><input class="input" type="date" id="fDl" name="deadline" value="${esc(s.deadline)}" /></div>
        <div class="field"><label for="fLinks">Link materi / sumber belajar</label><textarea class="input" id="fLinks" name="links" placeholder="Kursus Dicoding | https://dicoding.com/...\nhttps://youtube.com/...">${esc(linksToText(s.links))}</textarea><span class="hint">Satu link per baris. Format opsional: Judul | URL</span></div>
        ${isEdit ? '' : `<div class="field"><label for="fSubs">Sub materi (opsional)</label><textarea class="input" id="fSubs" name="subs" placeholder="Pengenalan\nVariabel & Tipe Data\nFungsi"></textarea><span class="hint">Satu sub materi per baris — bisa ditambah nanti.</span></div>`}`,
      onSubmit: (fd) => {
        const name = String(fd.get('name') || '').trim();
        if (!name) { toast('⚠️ Nama materi wajib diisi'); return false; }
        const data = { name, emoji: fd.get('emoji') || '📘', color: fd.get('color') || COLORS[0], desc: String(fd.get('desc') || '').trim(), deadline: fd.get('deadline') || '', links: parseLinks(fd.get('links')) };
        if (isEdit) Object.assign(s, data);
        else {
          const subs = String(fd.get('subs') || '').split('\n').map((x) => x.trim()).filter(Boolean).map((n) => ({ id: uid(), name: n.slice(0, 120), progress: 0, target: '', links: [], notes: '', doneAt: '' }));
          S.subjects.push({ id: uid(), created: today(), ...data, subs });
          toast(`🌱 "${name}" ditambahkan. Semangat memulai!`);
        }
        commit();
      },
    });
  }

  function subForm(subject, x) {
    const isEdit = !!x;
    x = x || { name: '', progress: 0, target: '', links: [], notes: '' };
    openModal({
      title: isEdit ? '✏️ Ubah Sub Materi' : `＋ Sub Materi · ${subject.emoji} ${subject.name}`,
      submitLabel: isEdit ? 'Simpan' : 'Tambah',
      body: `
        <div class="field"><label for="xName">Nama sub materi *</label><input class="input" id="xName" name="name" required maxlength="120" value="${esc(x.name)}" placeholder="mis. Fungsi & Scope" /></div>
        <div class="field"><label for="xProg">Progres: <strong id="xProgVal">${x.progress}%</strong></label><input type="range" id="xProg" name="progress" min="0" max="100" step="5" value="${x.progress}" /></div>
        <div class="field"><label for="xTarget">Target selesai</label><input class="input" type="date" id="xTarget" name="target" value="${esc(x.target)}" /></div>
        <div class="field"><label for="xLinks">Link materi / hasil belajar</label><textarea class="input" id="xLinks" name="links" placeholder="Video | https://...\nHasil latihan | https://github.com/...">${esc(linksToText(x.links))}</textarea><span class="hint">Satu link per baris. Format opsional: Judul | URL</span></div>
        <div class="field"><label for="xNotes">Catatan</label><textarea class="input" id="xNotes" name="notes" maxlength="500">${esc(x.notes)}</textarea></div>`,
      onSubmit: (fd) => {
        const name = String(fd.get('name') || '').trim();
        if (!name) { toast('⚠️ Nama sub materi wajib diisi'); return false; }
        const data = { name, target: fd.get('target') || '', links: parseLinks(fd.get('links')), notes: String(fd.get('notes') || '').trim() };
        const prog = clamp(parseInt(fd.get('progress'), 10) || 0, 0, 100);
        if (isEdit) { Object.assign(x, data); setProgress(subject, x, prog); }
        else { const nx = { id: uid(), progress: 0, doneAt: '', ...data }; subject.subs.push(nx); setProgress(subject, nx, prog, true); }
        commit();
      },
    });
    const r = $('#xProg');
    r.addEventListener('input', () => { $('#xProgVal').textContent = r.value + '%'; });
  }

  function quickProgress(subject, x) {
    openModal({
      title: `📈 ${x.name}`,
      submitLabel: 'Update',
      body: `<div class="muted small" style="margin-bottom:10px">${esc(subject.emoji)} ${esc(subject.name)}</div>
        <div style="text-align:center;font-size:3rem;font-weight:800;color:var(--primary)" id="qpVal">${x.progress}%</div>
        <input type="range" id="qp" name="progress" min="0" max="100" step="5" value="${x.progress}" />
        <div style="display:flex;gap:6px;justify-content:center;margin-top:12px;flex-wrap:wrap"><button type="button" class="btn sm" data-qd="-10">−10</button>${[25, 50, 75, 100].map((v) => `<button type="button" class="btn sm" data-qp="${v}">${v}%</button>`).join('')}<button type="button" class="btn sm" data-qd="10">+10</button></div>`,
      onSubmit: (fd) => { setProgress(subject, x, clamp(parseInt(fd.get('progress'), 10) || 0, 0, 100)); commit(); },
    });
    const r = $('#qp');
    const upd = () => { $('#qpVal').textContent = r.value + '%'; };
    r.addEventListener('input', upd);
    $$('[data-qp]').forEach((b) => b.addEventListener('click', () => { r.value = b.dataset.qp; upd(); }));
    $$('[data-qd]').forEach((b) => b.addEventListener('click', () => { r.value = clamp(+r.value + +b.dataset.qd, 0, 100); upd(); }));
  }

  function setProgress(subject, x, p, silent = false) {
    const before = x.progress;
    const subjBefore = subjProgress(subject);
    x.progress = p;
    if (p >= 100 && before < 100) {
      x.doneAt = today();
      {
        confetti();
        if (subject.subs.length && subjProgress(subject) >= 100 && subjBefore < 100) {
          setTimeout(() => confetti(220), 600);
          toast(`🏆 LUAR BIASA! Materi "${subject.name}" selesai 100%!`, 5000);
        } else toast(`🎉 "${x.name}" tuntas! ${praise()}`);
      }
    } else if (p < 100) {
      x.doneAt = '';
      if (p > before && !silent) toast(`📈 ${x.name}: ${before}% → ${p}%. ${praise()}`);
    }
  }

  function logForm(prefill = {}, existing) {
    const l = existing || { date: prefill.date || today(), subjectId: prefill.subjectId ?? ((S.subjects[0] && S.subjects[0].id) || ''), subId: prefill.subId || '', minutes: prefill.minutes || 30, notes: prefill.notes || '', link: '' };
    const subOpts = (sid, sel) => {
      const s = subjectById(sid);
      return '<option value="">— (tidak spesifik) —</option>' + (s ? s.subs.map((x) => `<option value="${x.id}" ${x.id === sel ? 'selected' : ''}>${x.progress >= 100 ? '✓ ' : ''}${esc(x.name)} (${x.progress}%)</option>`).join('') : '');
    };
    openModal({
      title: existing ? '✏️ Ubah Catatan Belajar' : '✍️ Catat Sesi Belajar',
      submitLabel: existing ? 'Simpan' : 'Simpan & dapatkan XP ✨',
      body: `
        <div class="row">
          <div class="field"><label for="lDate">Tanggal</label><input class="input" type="date" id="lDate" name="date" value="${esc(l.date)}" max="${today()}" required /></div>
          <div class="field"><label for="lMin">Durasi (menit)</label><input class="input" type="number" inputmode="numeric" id="lMin" name="minutes" min="1" max="1440" value="${l.minutes}" required /></div>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin:-6px 0 14px">${[15, 30, 45, 60, 90, 120].map((v) => `<button type="button" class="btn sm" data-min="${v}">${fmtMin(v)}</button>`).join('')}</div>
        <div class="field"><label for="lSubj">Materi pokok</label><select class="input" id="lSubj" name="subjectId"><option value="">— Belajar umum —</option>${S.subjects.map((s) => `<option value="${s.id}" ${s.id === l.subjectId ? 'selected' : ''}>${esc(s.emoji)} ${esc(s.name)}</option>`).join('')}</select></div>
        <div class="field"><label for="lSub">Sub materi</label><select class="input" id="lSub" name="subId">${subOpts(l.subjectId, l.subId)}</select></div>
        <div class="field" id="lProgWrap" hidden><label for="lProg">Update progres sub materi: <strong id="lProgVal"></strong></label><input type="range" id="lProg" name="progress" min="0" max="100" step="5" /></div>
        <div class="field"><label for="lNotes">Apa yang kamu pelajari?</label><textarea class="input" id="lNotes" name="notes" maxlength="1000" placeholder="Hari ini aku belajar tentang… Yang masih bingung…">${esc(l.notes)}</textarea></div>
        <div class="field"><label for="lLink">Link hasil belajar</label><input class="input" id="lLink" name="link" value="${esc(l.link)}" placeholder="https://github.com/... / Google Drive / Notion / blog" /></div>`,
      onSubmit: (fd) => {
        const minutes = clamp(parseInt(fd.get('minutes'), 10) || 0, 1, 1440);
        const date = fd.get('date') || today();
        const rawLink = String(fd.get('link') || '').trim();
        const link = safeUrl(rawLink);
        if (rawLink && !link) { toast('⚠️ Link tidak valid (gunakan http/https)'); return false; }
        const data = { date, minutes, subjectId: fd.get('subjectId') || '', subId: fd.get('subId') || '', notes: String(fd.get('notes') || '').trim(), link };
        if (existing) Object.assign(existing, data);
        else S.logs.push({ id: uid(), created: new Date().toISOString(), ...data });
        const s = subjectById(data.subjectId);
        const x = s && s.subs.find((y) => y.id === data.subId);
        if (x && fd.get('progress') !== null && !$('#lProgWrap').hidden) {
          const p = clamp(parseInt(fd.get('progress'), 10) || 0, 0, 100);
          if (p !== x.progress) setProgress(s, x, p);
        }
        if (!existing) {
          const tm = minutesOn(today());
          if (date === today() && S.targets.dailyMinutes && tm >= S.targets.dailyMinutes && tm - minutes < S.targets.dailyMinutes) { confetti(); toast(`🎯 Target harian ${fmtMin(S.targets.dailyMinutes)} tercapai! ${praise()}`, 4500); }
          else toast(`✨ +${Math.round(minutes / 5) + 5} XP · ${praise()}`);
        }
        commit();
      },
    });
    const subjSel = $('#lSubj'), subSel = $('#lSub'), wrap = $('#lProgWrap'), r = $('#lProg');
    const syncProg = () => {
      const s = subjectById(subjSel.value);
      const x = s && s.subs.find((y) => y.id === subSel.value);
      wrap.hidden = !x;
      if (x) { r.value = x.progress; $('#lProgVal').textContent = x.progress + '%'; }
    };
    subjSel.addEventListener('change', () => { subSel.innerHTML = subOpts(subjSel.value, ''); syncProg(); });
    subSel.addEventListener('change', syncProg);
    r.addEventListener('input', () => { $('#lProgVal').textContent = r.value + '%'; });
    $$('[data-min]').forEach((b) => b.addEventListener('click', () => { $('#lMin').value = b.dataset.min; }));
    syncProg();
  }

  function goalForm(period, key) {
    const label = period === 'week'
      ? `minggu ${fmtShort(key)} – ${fmtShort(ymd(addDays(parseD(key), 6)))}`
      : `${MONTHS[+key.slice(5) - 1]} ${key.slice(0, 4)}`;
    openModal({
      title: `🎯 Target ${period === 'week' ? 'Mingguan' : 'Bulanan'}`,
      submitLabel: 'Tambah Target',
      body: `<div class="muted small" style="margin-bottom:12px">Untuk ${label}</div>
        <div class="field"><label for="gTitle">Apa targetmu? *</label><input class="input" id="gTitle" name="title" required maxlength="140" placeholder="${period === 'week' ? 'mis. Selesaikan 3 video tutorial React' : 'mis. Bikin 1 project portofolio'}" /></div>
        <div class="field"><label for="gSubj">Terkait materi (opsional)</label><select class="input" id="gSubj" name="subjectId"><option value="">—</option>${S.subjects.map((s) => `<option value="${s.id}">${esc(s.emoji)} ${esc(s.name)}</option>`).join('')}</select></div>`,
      onSubmit: (fd) => {
        const title = String(fd.get('title') || '').trim();
        if (!title) { toast('⚠️ Target wajib diisi'); return false; }
        S.goals.push({ id: uid(), period, key, title, subjectId: fd.get('subjectId') || '', done: false });
        commit(); toast('🎯 Target ditambahkan. Kamu pasti bisa!');
      },
    });
  }

  // ================= Actions (event delegation) =================
  document.addEventListener('click', (e) => {
    const a = e.target.closest('[data-act]');
    if (!a) return;
    const act = a.dataset.act;
    const subject = a.dataset.sid && subjectById(a.dataset.sid);
    const sub = subject && a.dataset.id && subject.subs.find((x) => x.id === a.dataset.id);
    switch (act) {
      case 'goto': go(a.dataset.view); break;
      case 'new-subject': subjectForm(); break;
      case 'edit-subject': subject && subjectForm(subject); break;
      case 'del-subject':
        subject && confirmBox(`Hapus materi "${subject.name}" beserta ${subject.subs.length} sub materinya? Catatan jurnal tetap disimpan.`, () => {
          S.subjects = S.subjects.filter((s) => s !== subject); commit(); toast('🗑️ Materi dihapus');
        });
        break;
      case 'new-sub': subject && subForm(subject); break;
      case 'edit-sub': sub && subForm(subject, sub); break;
      case 'del-sub': sub && confirmBox(`Hapus sub materi "${sub.name}"?`, () => { subject.subs = subject.subs.filter((x) => x !== sub); commit(); }); break;
      case 'quick-progress': sub && quickProgress(subject, sub); break;
      case 'toggle-sub':
        if (sub) {
          if (sub.progress >= 100) { setProgress(subject, sub, sub.prev && sub.prev < 100 ? sub.prev : 0); }
          else { sub.prev = sub.progress; setProgress(subject, sub, 100); }
          commit();
        }
        break;
      case 'new-log': logForm({ subjectId: a.dataset.sid, subId: a.dataset.subid, date: a.dataset.date && a.dataset.date <= today() ? a.dataset.date : undefined }); break;
      case 'edit-log': { const l = S.logs.find((x) => x.id === a.dataset.id); l && logForm({}, l); break; }
      case 'del-log': confirmBox('Hapus catatan belajar ini?', () => { S.logs = S.logs.filter((x) => x.id !== a.dataset.id); commit(); }); break;
      case 'next-quote': S.quoteOffset = (S.quoteOffset || 0) + 1; save(); render(); break;
      case 'subj-filter': subjFilter = a.dataset.k; renderSubjects(); break;
      case 'new-goal': goalForm(a.dataset.period, a.dataset.key); break;
      case 'toggle-goal': {
        const g = S.goals.find((x) => x.id === a.dataset.id);
        if (g) { g.done = !g.done; if (g.done) { confetti(70); toast(`✅ Target tercapai! ${praise()}`); } commit(); }
        break;
      }
      case 'del-goal': S.goals = S.goals.filter((x) => x.id !== a.dataset.id); commit(); break;
      case 'goal-tab': goalTab = a.dataset.k; renderCalendar(); break;
      case 'cal-prev': calCursor = new Date(calCursor.getFullYear(), calCursor.getMonth() - 1, 1); renderCalendar(); break;
      case 'cal-next': calCursor = new Date(calCursor.getFullYear(), calCursor.getMonth() + 1, 1); renderCalendar(); break;
      case 'cal-today': calCursor = new Date(new Date().getFullYear(), new Date().getMonth(), 1); calSelected = today(); renderCalendar(); break;
      case 'cal-pick': {
        calSelected = a.dataset.d;
        const d = parseD(calSelected);
        if (d.getMonth() !== calCursor.getMonth()) calCursor = new Date(d.getFullYear(), d.getMonth(), 1);
        renderCalendar();
        break;
      }
      case 'ics': downloadICS(); break;
      case 'sync-now': syncNow(true); break;
      case 'sync-off': confirmBox('Putuskan sinkron di perangkat ini? Data di perangkat ini tetap ada; data di perangkat lain tidak berubah.', () => { S.sync = { token: '', gistId: '', last: 0 }; save(); renderSettings(); toast('Sinkron diputus'); }, 'Putuskan'); break;
      case 'focus-start': fStart(); break;
      case 'focus-pause': fPause(); break;
      case 'focus-reset': fReset(); break;
      case 'focus-skip': fSkip(); break;
      case 'focus-mode': if (F.status !== 'running') fSwitch(a.dataset.k); else toast('Jeda dulu timer-nya untuk ganti mode'); break;
      case 'focus-preset': F.focusMin = +a.dataset.f; F.breakMin = +a.dataset.b; if (F.status !== 'running') fReset(); else { saveF(); renderFocus(); } break;
      case 'focus-custom': focusCustom(); break;
      case 'journal-tab': journalTab = a.dataset.k; renderJournal(); break;
      case 'stats-prev': statsMonth = new Date(statsMonth.getFullYear(), statsMonth.getMonth() - 1, 1); renderJournal(); break;
      case 'stats-next': statsMonth = new Date(statsMonth.getFullYear(), statsMonth.getMonth() + 1, 1); renderJournal(); break;
      case 'notif-perm': askPermission(); break;
      case 'notif-test': notify('🌱 Growza', 'Ini contoh pengingat. Semangat belajar hari ini!'); break;
      case 'export': exportData(); break;
      case 'import-paste': importPaste(); break;
      case 'sample': loadSample(); break;
      case 'reset': confirmBox('Semua materi, jurnal, dan target akan dihapus permanen.', () => { const th = S.theme, sy = S.sync, dl = S.deleted; S = defaults(); S.theme = th; S.sync = sy; S.deleted = dl; commit(); toast('Data direset'); }, 'Hapus Semua'); break;
      case 'dismiss-banner': S.reminder.lastNotified = today(); bannerDismissed = today(); save(); renderBanner(); break;
      default: break;
    }
  });
  $('#fabLog').addEventListener('click', () => logForm());

  // ================= Reminders =================
  let bannerDismissed = '';
  function reminderDue() {
    const R = S.reminder;
    if (!R.enabled) return false;
    const now = new Date();
    if (!R.days.includes(now.getDay())) return false;
    const [h, m] = (R.time || '19:00').split(':').map(Number);
    if (now.getHours() * 60 + now.getMinutes() < h * 60 + m) return false;
    return minutesOn(today()) === 0;
  }
  function renderBanner() {
    const b = $('#reminderBanner');
    const show = reminderDue() && bannerDismissed !== today();
    b.hidden = !show;
    if (show) {
      const st = streak();
      b.innerHTML = `<div><strong>⏰ Hai${S.profile.name ? ' ' + esc(S.profile.name) : ''}, kamu belum belajar hari ini!</strong><div class="small muted">${st ? `Streak ${st} hari-mu menunggu — jangan sampai putus 🔥` : 'Mulai dengan 15 menit saja. Sedikit lebih baik daripada tidak sama sekali 🌱'}</div></div>
        <div style="display:flex;gap:8px"><button class="btn primary sm" data-act="new-log">✍️ Catat sekarang</button><button class="btn sm" data-act="dismiss-banner">Nanti</button></div>`;
    }
  }
  window.growzaNativePermission = () => {
    toast(NATIVE.notificationsAllowed() ? '🔔 Notifikasi diaktifkan!' : '⛔ Izin notifikasi ditolak');
    if (currentView === 'settings') renderSettings();
  };
  async function askPermission() {
    if (NATIVE) { if (NATIVE.notificationsAllowed()) toast('🔔 Notifikasi sudah aktif'); else NATIVE.requestNotificationPermission(); return; }
    if (!('Notification' in window)) { toast('⚠️ Browser ini tidak mendukung notifikasi'); return; }
    const p = await Notification.requestPermission();
    toast(p === 'granted' ? '🔔 Notifikasi diaktifkan!' : '⛔ Izin notifikasi ditolak');
    if (currentView === 'settings') renderSettings();
  }
  async function notify(title, body) {
    if (NATIVE) { if (NATIVE.notificationsAllowed()) NATIVE.notify(title, body); else toast(`${title}: ${body}`, 5000); return; }
    if (!('Notification' in window) || Notification.permission !== 'granted') { toast(`${title}: ${body}`, 5000); return; }
    try {
      const reg = 'serviceWorker' in navigator && (await navigator.serviceWorker.getRegistration());
      if (reg) await reg.showNotification(title, { body, icon: 'assets/icon.svg', badge: 'assets/icon.svg', tag: 'growza-reminder' });
      else new Notification(title, { body, icon: 'assets/icon.svg' });
    } catch { toast(`${title}: ${body}`, 5000); }
  }
  function reminderTick() {
    renderBanner();
    const t = today();
    if (NATIVE) return; // the Android app schedules its own notifications
    if (reminderDue() && S.reminder.lastNotified !== t) {
      S.reminder.lastNotified = t; save();
      const st = streak();
      notify('⏰ Waktunya belajar!', st ? `Streak ${st} hari-mu menunggu. Yuk lanjutkan 🔥` : 'Belum ada catatan belajar hari ini. 15 menit saja, yuk! 🌱');
    }
    if (S.reminder.enabled && S.reminder.lastDeadlineNotified !== t) {
      const urgent = deadlineItems().filter((i) => i.days <= 1);
      if (urgent.length) {
        S.reminder.lastDeadlineNotified = t; save();
        const over = urgent.filter((i) => i.days < 0).length;
        notify('📌 Tenggat belajar', `${urgent.length} target ${over ? `(${over} terlewat) ` : ''}jatuh tempo: ${urgent.slice(0, 3).map((i) => i.title).join(', ')}`);
      }
    }
  }

  // ================= ICS export =================
  function downloadICS() {
    const esc2 = (s) => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
    const dt = (s) => s.replace(/-/g, '');
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
    const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Growza//Learning Tracker//ID', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:Growza Belajar'];
    const R = S.reminder;
    if (R.enabled && R.days.length) {
      const [h, m] = R.time.split(':');
      const BY = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
      L.push('BEGIN:VEVENT', `UID:growza-daily-reminder@growza`, `DTSTAMP:${stamp}`, `DTSTART:${dt(today())}T${h}${m}00`, `DURATION:PT${Math.max(15, S.targets.dailyMinutes || 30)}M`,
        `RRULE:FREQ=WEEKLY;BYDAY=${R.days.map((d) => BY[d]).join(',')}`, 'SUMMARY:🌱 Waktunya belajar (Growza)',
        `DESCRIPTION:${esc2(`Target harian: ${fmtMin(S.targets.dailyMinutes)}. Jangan lupa catat hasil belajarmu di Growza!`)}`,
        'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Waktunya belajar!', 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT');
    }
    const allDay = (id, date, summary, desc) => {
      const next = ymd(addDays(parseD(date), 1));
      L.push('BEGIN:VEVENT', `UID:${id}@growza`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${dt(date)}`, `DTEND;VALUE=DATE:${dt(next)}`, `SUMMARY:${esc2(summary)}`, `DESCRIPTION:${esc2(desc)}`,
        'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc2(summary)}`, 'TRIGGER:-PT15H', 'END:VALARM', 'END:VEVENT');
    };
    S.subjects.forEach((s) => {
      if (s.deadline && subjProgress(s) < 100) allDay(`subj-${s.id}`, s.deadline, `🏁 Tenggat: ${s.name}`, `Materi pokok · progres ${subjProgress(s)}%`);
      s.subs.forEach((x) => { if (x.target && x.progress < 100) allDay(`sub-${x.id}`, x.target, `🎯 ${x.name}`, `${s.name} · progres ${x.progress}%`); });
    });
    L.push('END:VCALENDAR');
    const text = L.map((line) => {
      // fold lines > 74 octets (rough, by chars)
      const out = []; let s = line;
      while (s.length > 70) { out.push(s.slice(0, 70)); s = ' ' + s.slice(70); }
      out.push(s); return out.join('\r\n');
    }).join('\r\n');
    const BY2 = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
    const [hh, mm] = (R.time || '19:00').split(':');
    const st = `${dt(today())}T${hh}${mm}00`;
    const endD = new Date(parseD(today())); endD.setHours(+hh, +mm + Math.max(15, S.targets.dailyMinutes || 30));
    const en = `${dt(ymd(endD))}T${pad(endD.getHours())}${pad(endD.getMinutes())}00`;
    const gcal = 'https://calendar.google.com/calendar/render?' + new URLSearchParams({
      action: 'TEMPLATE', text: '🌱 Waktunya belajar (Growza)', dates: `${st}/${en}`,
      details: `Target harian: ${fmtMin(S.targets.dailyMinutes)}. Jangan lupa catat hasil belajarmu di Growza!`,
      recur: `RRULE:FREQ=WEEKLY;BYDAY=${(R.days.length ? R.days : [0, 1, 2, 3, 4, 5, 6]).map((d) => BY2[d]).join(',')}`,
    }).toString();
    exportBox({
      title: '📅 Tambahkan ke Kalender',
      intro: `<p style="margin-top:0"><strong>Cara tercepat:</strong> buat pengingat belajar harian (jam ${esc(R.time)}) langsung di Google Calendar.</p>
        <p><a class="btn primary" href="${esc(gcal)}" target="_blank" rel="noopener noreferrer">➕ Buka di Google Calendar</a></p>
        <p class="muted small">Untuk memasukkan <strong>semua</strong> target & tenggat sekaligus: unduh file .ics lalu impor di Google Calendar (Setelan → Impor) atau buka di Apple Calendar. Jika tombol unduh tidak bekerja, salin teks di bawah dan simpan sebagai file <code>growza.ics</code>.</p>`,
      name: `growza-kalender-${today()}.ics`, text, type: 'text/calendar',
    });
  }

  // ================= Data import/export =================
  function download(name, text, type) {
    if (NATIVE) { const where = NATIVE.saveFile(name, text, type); toast(where ? `✅ Tersimpan: ${where}` : '⚠️ Gagal menyimpan file', 4500); return; }
    const blob = new Blob([text], { type });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  function exportBox({ title, intro, name, text, type }) {
    openModal({
      title,
      body: `${intro}<textarea class="input" id="exportText" readonly style="min-height:160px;font-family:ui-monospace,monospace;font-size:.75rem">${esc(text)}</textarea>`,
      extraFoot: '<button type="button" class="btn" id="exCopy">📋 Salin</button><button type="button" class="btn" id="exDl">⬇️ Unduh file</button>',
    });
    $('#exCopy').addEventListener('click', async () => {
      const ta = $('#exportText');
      try { await navigator.clipboard.writeText(text); toast('📋 Tersalin!'); } catch { ta.focus(); ta.select(); toast('Teks sudah dipilih — tekan Ctrl/Cmd+C'); }
    });
    $('#exDl').addEventListener('click', () => { download(name, text, type); if (!NATIVE) toast('⬇️ Mengunduh…'); });
  }
  function exportData() {
    exportBox({
      title: '💾 Cadangkan Data',
      intro: '<p style="margin-top:0" class="muted small">Simpan teks ini (salin ke catatan / Google Drive) atau unduh sebagai file. Pulihkan lewat <strong>Impor</strong> di Pengaturan.</p>',
      name: `growza-backup-${today()}.json`, text: JSON.stringify({ ...S, sync: undefined }, null, 2), type: 'application/json',
    });
  }
  function restoreFrom(raw) {
    const p = JSON.parse(raw);
    if (!p || !Array.isArray(p.subjects) || !Array.isArray(p.logs)) throw new Error('format');
    const d = defaults();
    const keepSync = S.sync;
    S = { ...d, ...p, profile: { ...d.profile, ...p.profile }, targets: { ...d.targets, ...p.targets }, reminder: { ...d.reminder, ...p.reminder }, sync: keepSync, deleted: { ...(S.deleted || {}), ...(p.deleted || {}) } };
    S.goals = Array.isArray(S.goals) ? S.goals : [];
    S.subjects.forEach((s) => { s.links = (s.links || []).filter((l) => safeUrl(l.url)); s.subs = s.subs || []; s.subs.forEach((x) => { x.links = (x.links || []).filter((l) => safeUrl(l.url)); }); });
    S.logs.forEach((l) => { l.link = safeUrl(l.link); });
    applyTheme(); commit(); toast('✅ Data berhasil dipulihkan');
  }
  function importPaste() {
    openModal({
      title: '⬆️ Pulihkan dari Teks',
      submitLabel: 'Pulihkan',
      body: '<p class="muted small" style="margin-top:0">Tempel teks cadangan Growza (JSON). Data sekarang akan diganti.</p><textarea class="input" id="impText" name="json" style="min-height:180px;font-family:ui-monospace,monospace;font-size:.75rem"></textarea>',
      onSubmit: (fd) => { try { restoreFrom(String(fd.get('json') || '')); } catch { toast('⚠️ Teks cadangan tidak valid'); return false; } },
    });
  }
  function importData(e) {
    const f = e.target.files[0];
    if (!f) return;
    const rd = new FileReader();
    rd.onload = () => { try { restoreFrom(rd.result); } catch { toast('⚠️ File tidak valid'); } };
    rd.readAsText(f);
  }

  function loadSample() {
    const t = new Date();
    const d = (n) => ymd(addDays(t, n));
    const mk = (name, progress, target, links = [], notes = '') => ({ id: uid(), name, progress, target, links, notes, doneAt: progress >= 100 ? d(-Math.floor(Math.random() * 10) - 1) : '' });
    const js = { id: uid(), created: d(-30), name: 'Belajar JavaScript', emoji: '💻', color: '#6d5dfc', desc: 'Menguasai dasar JS untuk jadi Front-End Developer', deadline: d(40),
      links: [{ title: 'MDN JavaScript Guide', url: 'https://developer.mozilla.org/id/docs/Web/JavaScript/Guide' }],
      subs: [mk('Variabel & Tipe Data', 100, d(-20)), mk('Fungsi & Scope', 100, d(-10)), mk('Array & Object', 70, d(3), [{ title: 'Latihan', url: 'https://github.com/' }]), mk('DOM Manipulation', 30, d(12)), mk('Async / Await & Fetch API', 0, d(25))] };
    const ux = { id: uid(), created: d(-20), name: 'UI/UX Design', emoji: '🎨', color: '#22c3a6', desc: 'Bisa mendesain aplikasi mobile yang enak dipakai', deadline: d(60),
      links: [{ title: 'Figma Learn', url: 'https://help.figma.com/' }],
      subs: [mk('Design Thinking', 100, d(-5)), mk('Wireframing', 60, d(6)), mk('Prototype di Figma', 20, d(20)), mk('Usability Testing', 0, d(35))] };
    const en = { id: uid(), created: d(-15), name: 'Bahasa Inggris (TOEFL)', emoji: '🗣️', color: '#f5a524', desc: 'Target skor 550', deadline: d(90), links: [],
      subs: [mk('Listening Section', 40, d(14)), mk('Structure & Written Expression', 25, d(28)), mk('Reading Comprehension', 10, d(45))] };
    S.subjects.push(js, ux, en);
    const notes = ['Latihan soal & bikin ringkasan', 'Nonton tutorial lalu praktik', 'Review catatan minggu lalu', 'Mengerjakan mini project', 'Diskusi di komunitas'];
    for (let i = 20; i >= 1; i--) {
      if (Math.random() < 0.3 && i > 4) continue;
      const s = [js, ux, en][i % 3];
      const sub = s.subs[Math.floor(Math.random() * s.subs.length)];
      S.logs.push({ id: uid(), created: new Date(addDays(t, -i)).toISOString(), date: d(-i), subjectId: s.id, subId: sub.id, minutes: [25, 30, 45, 60, 90][Math.floor(Math.random() * 5)], notes: notes[i % notes.length], link: i % 4 === 0 ? 'https://github.com/' : '' });
    }
    S.goals.push({ id: uid(), period: 'week', key: weekKey(t), title: 'Selesaikan latihan Array & Object', subjectId: js.id, done: false });
    S.goals.push({ id: uid(), period: 'week', key: weekKey(t), title: 'Bikin 2 wireframe aplikasi', subjectId: ux.id, done: true });
    S.goals.push({ id: uid(), period: 'month', key: monthKey(t), title: 'Bikin 1 project portofolio JS', subjectId: js.id, done: false });
    S.goals.push({ id: uid(), period: 'month', key: monthKey(t), title: 'Ikut 1 simulasi tes TOEFL', subjectId: en.id, done: false });
    commit();
    toast('✨ Data contoh ditambahkan');
  }

  // ================= Change tracking (for sync) =================
  // Every synced record carries `u` (last-modified ms). Changes are detected by
  // comparing each record with a snapshot taken at the previous commit.
  let prevMap = new Map();
  function snapshotMap() {
    const m = new Map();
    const strip = (o) => { const { u, ...r } = o; return r; };
    S.subjects.forEach((s) => {
      const { subs, u, ...rest } = s;
      m.set('s:' + s.id, [JSON.stringify(rest), s]);
      (subs || []).forEach((x) => m.set('x:' + x.id, [JSON.stringify({ ...strip(x), _p: s.id }), x]));
    });
    S.logs.forEach((l) => m.set('l:' + l.id, [JSON.stringify(strip(l)), l]));
    S.goals.forEach((g) => m.set('g:' + g.id, [JSON.stringify(strip(g)), g]));
    m.set('settings', [JSON.stringify({ p: S.profile, t: S.targets, r: [S.reminder.enabled, S.reminder.time, S.reminder.days] }), null]);
    return m;
  }
  function stampChanges() {
    const now = Date.now();
    const cur = snapshotMap();
    S.deleted = S.deleted || {};
    cur.forEach(([json, ref], key) => {
      const prev = prevMap.get(key);
      if (prev && prev[0] === json) return;
      if (key === 'settings') { if (prev) S.settingsU = now; } else ref.u = now;
    });
    prevMap.forEach((_, key) => { if (!cur.has(key)) S.deleted[key] = now; });
    prevMap = snapshotMap();
  }

  // ================= Sync HP ↔ laptop (via GitHub Gist) =================
  const GIST_FILE = 'growza-sync.json';
  let syncing = false, syncTimer = null, syncMsg = '', syncErr = false;
  const syncOn = () => !!(S.sync && S.sync.token);
  const clone = (o) => JSON.parse(JSON.stringify(o));
  function syncPayload() {
    const cutoff = Date.now() - 180 * 864e5;
    const deleted = {};
    Object.entries(S.deleted || {}).forEach(([k, t]) => { if (t > cutoff) deleted[k] = t; });
    S.deleted = deleted;
    const R = S.reminder;
    return { app: 'growza', v: 1, subjects: S.subjects, logs: S.logs, goals: S.goals, deleted,
      profile: S.profile, targets: S.targets, reminder: { enabled: R.enabled, time: R.time, days: R.days }, settingsU: S.settingsU || 0 };
  }
  function applyRemote(R) {
    const del = { ...(S.deleted || {}) };
    Object.entries(R.deleted || {}).forEach(([k, t]) => { if (!del[k] || t > del[k]) del[k] = t; });
    const alive = (k, it) => !(del[k] && del[k] >= (it.u || 0));
    const pick = (a, b) => (!a ? b : (b.u || 0) > (a.u || 0) ? b : a);

    const subjMap = new Map();
    [...S.subjects, ...(R.subjects || [])].forEach((s) => subjMap.set(s.id, pick(subjMap.get(s.id), s)));
    const subsAll = new Map();
    [...S.subjects, ...(R.subjects || [])].forEach((s) => (s.subs || []).forEach((x) => {
      const cur = subsAll.get(x.id);
      if (!cur || pick(cur.item, x) === x) subsAll.set(x.id, { item: x, parent: s.id });
    }));
    const subsBy = {};
    subsAll.forEach(({ item, parent }, id) => { if (alive('x:' + id, item)) (subsBy[parent] = subsBy[parent] || []).push(clone(item)); });
    const subjects = [...subjMap.keys()].filter((id) => alive('s:' + id, subjMap.get(id))).map((id) => {
      const { subs, ...rest } = subjMap.get(id);
      return { ...clone(rest), subs: subsBy[id] || [] };
    });
    const mergeList = (a, b, pfx) => {
      const m = new Map();
      [...a, ...(b || [])].forEach((x) => m.set(x.id, pick(m.get(x.id), x)));
      return [...m.values()].filter((x) => alive(pfx + x.id, x)).map(clone);
    };
    S.subjects = subjects;
    S.logs = mergeList(S.logs, R.logs, 'l:');
    S.goals = mergeList(S.goals, R.goals, 'g:');
    S.deleted = del;
    if ((R.settingsU || 0) > (S.settingsU || 0)) {
      S.profile = { ...S.profile, ...(R.profile || {}) };
      S.targets = { ...S.targets, ...(R.targets || {}) };
      if (R.reminder) Object.assign(S.reminder, { enabled: R.reminder.enabled, time: R.reminder.time, days: R.reminder.days });
      S.settingsU = R.settingsU;
    }
    prevMap = snapshotMap();
  }
  async function gh(path, opts = {}) {
    const r = await fetch('https://api.github.com' + path, {
      ...opts, cache: 'no-store',
      headers: { Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + S.sync.token, ...(opts.body ? { 'Content-Type': 'application/json' } : {}) },
    });
    if (r.status === 401) throw Object.assign(new Error('Token tidak valid / kedaluwarsa. Buat token baru.'), { status: 401 });
    if (r.status === 404) throw Object.assign(new Error('Data sinkron tidak ditemukan'), { status: 404 });
    if (r.status === 403) throw Object.assign(new Error('Akses ditolak GitHub. Pastikan token mencentang "gist".'), { status: 403 });
    if (!r.ok) throw Object.assign(new Error('GitHub error ' + r.status), { status: r.status });
    return r.json();
  }
  async function readGist(id) {
    const g = await gh('/gists/' + id);
    const f = g.files && g.files[GIST_FILE];
    if (!f) return null;
    const txt = f.truncated ? await (await fetch(f.raw_url, { cache: 'no-store' })).text() : f.content;
    try { const p = JSON.parse(txt); return p && p.app === 'growza' ? p : null; } catch { return null; }
  }
  async function findGist() {
    for (let page = 1; page <= 5; page++) {
      const list = await gh(`/gists?per_page=100&page=${page}`);
      const g = list.find((x) => x.files && x.files[GIST_FILE]);
      if (g) return g.id;
      if (list.length < 100) break;
    }
    return '';
  }
  function scheduleSync(ms = 4000) {
    if (!syncOn()) return;
    clearTimeout(syncTimer);
    syncTimer = setTimeout(() => syncNow(false), ms);
  }
  async function syncNow(manual) {
    if (!syncOn() || syncing) return;
    if (!manual && modal.open) { scheduleSync(5000); return; } // don't swap data under an open form
    if (!navigator.onLine) { syncMsg = 'Offline — akan sinkron saat online'; syncErr = false; renderSyncStatus(); return; }
    syncing = true; syncMsg = 'Menyinkronkan…'; syncErr = false; renderSyncStatus();
    try {
      let remote = null;
      if (S.sync.gistId) {
        try { remote = await readGist(S.sync.gistId); } catch (e) { if (e.status === 404) S.sync.gistId = ''; else throw e; }
      }
      if (!S.sync.gistId) {
        const found = await findGist();
        if (found) { S.sync.gistId = found; remote = await readGist(found); }
      }
      const before = JSON.stringify(syncPayload());
      if (remote) applyRemote(remote);
      const body = JSON.stringify(syncPayload());
      if (!remote || JSON.stringify(remote) !== body) {
        const files = { [GIST_FILE]: { content: body } };
        if (S.sync.gistId) await gh('/gists/' + S.sync.gistId, { method: 'PATCH', body: JSON.stringify({ files }) });
        else {
          const g = await gh('/gists', { method: 'POST', body: JSON.stringify({ description: 'Growza — data sinkron (jangan dihapus)', public: false, files }) });
          S.sync.gistId = g.id;
        }
      }
      S.sync.last = Date.now();
      syncMsg = '';
      save();
      if (before !== body) { render(); checkNewBadges(); }
      if (manual) toast(before !== body ? '🔄 Sinkron berhasil — data diperbarui' : '🔄 Sinkron berhasil');
    } catch (e) {
      syncErr = true;
      syncMsg = e.message || 'Gagal sinkron';
      if (manual) toast('⚠️ ' + syncMsg, 5000);
    } finally {
      syncing = false;
      renderSyncStatus();
    }
  }
  const ago = (ms) => {
    const s = Math.round((Date.now() - ms) / 1000);
    if (s < 60) return 'baru saja';
    if (s < 3600) return `${Math.floor(s / 60)} menit lalu`;
    if (s < 86400) return `${Math.floor(s / 3600)} jam lalu`;
    return `${Math.floor(s / 86400)} hari lalu`;
  };
  function syncStatusHTML() {
    const cls = syncing ? 'busy' : syncErr ? 'err' : '';
    const txt = syncMsg || (S.sync && S.sync.last ? `Tersinkron ${ago(S.sync.last)}` : 'Belum pernah sinkron');
    return `<span class="sync-dot ${cls}"></span><span>${esc(txt)}</span>`;
  }
  function renderSyncStatus() { const el = $('#syncStatus'); if (el) el.innerHTML = syncStatusHTML(); }
  function syncCardHTML() {
    if (syncOn()) {
      return `<div class="card span-2">
        <h3>🔄 Sinkron HP ↔ Laptop</h3>
        <div class="sync-status" id="syncStatus">${syncStatusHTML()}</div>
        <p class="muted small">Data otomatis disinkronkan setiap ada perubahan dan setiap aplikasi dibuka. Pasang token yang sama di perangkat lain agar datanya menyatu.</p>
        <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn primary" data-act="sync-now">🔄 Sinkronkan sekarang</button><button class="btn danger" data-act="sync-off">Putuskan</button></div>
      </div>`;
    }
    return `<form class="card span-2" id="syncForm">
      <h3>🔄 Sinkron HP ↔ Laptop</h3>
      <p class="muted small" style="margin-top:0">Pakai akun GitHub kamu sebagai tempat penyimpanan bersama (gratis). Data disimpan sebagai <em>secret gist</em> (tidak muncul di profil publik) dan menyatu otomatis antara HP, tablet, dan laptop.</p>
      <ol class="steps">
        <li>Buka <a href="https://github.com/settings/tokens/new?scopes=gist&amp;description=Growza%20Sync" target="_blank" rel="noopener noreferrer">halaman pembuatan token GitHub</a> (login dulu bila diminta).</li>
        <li>Pada <strong>Expiration</strong> pilih <em>No expiration</em>, pastikan hanya <strong>gist</strong> yang dicentang, lalu klik <strong>Generate token</strong>.</li>
        <li>Salin token (diawali <code>ghp_</code>), tempel di bawah, klik <strong>Hubungkan</strong>.</li>
        <li>Lakukan langkah 3 di perangkat lain dengan <strong>token yang sama</strong>. Simpan token di tempat aman.</li>
      </ol>
      <div class="field"><label for="syncToken">Token GitHub</label><input class="input" id="syncToken" name="token" type="password" autocomplete="off" placeholder="ghp_xxxxxxxxxxxx" /></div>
      <button class="btn primary" type="submit">🔗 Hubungkan</button>
    </form>`;
  }

  // ================= Focus mode (Pomodoro) =================
  const FKEY = 'growza:focus';
  let F = { mode: 'focus', status: 'idle', endAt: 0, remain: 0, total: 0, subjectId: '', subId: '', focusMin: 25, breakMin: 5, date: '', count: 0, mins: 0 };
  try { F = { ...F, ...JSON.parse(localStorage.getItem(FKEY) || '{}') }; } catch { /* ignore */ }
  const saveF = () => { try { localStorage.setItem(FKEY, JSON.stringify(F)); } catch { /* ignore */ } };
  const fDur = (mode = F.mode) => (mode === 'focus' ? F.focusMin : F.breakMin) * 60000;
  const fRemain = () => (F.status === 'running' ? Math.max(0, F.endAt - Date.now()) : F.status === 'paused' ? F.remain : fDur());
  const fmtClock = (ms) => { const t = Math.ceil(ms / 1000); return `${pad(Math.floor(t / 60))}:${pad(t % 60)}`; };
  function fToday() { if (F.date !== today()) { F.date = today(); F.count = 0; F.mins = 0; } }
  let actx = null, wakeLock = null;
  function unlockAudio() { try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); actx.resume(); } catch { /* ignore */ } }
  function chime() {
    try {
      unlockAudio();
      [0, 0.28, 0.56].forEach((t, i) => {
        const o = actx.createOscillator(), g = actx.createGain();
        o.frequency.value = [660, 880, 1046][i];
        g.gain.setValueAtTime(0.0001, actx.currentTime + t);
        g.gain.exponentialRampToValueAtTime(0.3, actx.currentTime + t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + t + 0.25);
        o.connect(g).connect(actx.destination); o.start(actx.currentTime + t); o.stop(actx.currentTime + t + 0.3);
      });
    } catch { /* ignore */ }
    try { navigator.vibrate && navigator.vibrate([300, 150, 300, 150, 500]); } catch { /* ignore */ }
  }
  async function keepAwake(on) {
    if (NATIVE && NATIVE.keepScreenOn) { try { NATIVE.keepScreenOn(on); } catch { /* ignore */ } return; }
    try {
      if (on && 'wakeLock' in navigator && !wakeLock) wakeLock = await navigator.wakeLock.request('screen');
      if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
    } catch { wakeLock = null; }
  }
  function nativeFocus(on) {
    if (!NATIVE || !NATIVE.scheduleFocus) return;
    try {
      if (on) NATIVE.scheduleFocus(F.endAt, F.mode === 'focus' ? '🎉 Sesi fokus selesai!' : '☕ Istirahat selesai', F.mode === 'focus' ? 'Saatnya istirahat sejenak. Buka Growza untuk menyimpan sesi ke jurnal.' : 'Siap lanjut fokus lagi? 💪');
      else NATIVE.cancelFocus();
    } catch { /* ignore */ }
  }
  function fStart() {
    unlockAudio();
    if (F.status === 'paused') F.endAt = Date.now() + F.remain;
    else { F.total = fDur(); F.endAt = Date.now() + F.total; }
    F.status = 'running';
    saveF(); nativeFocus(true); keepAwake(true); renderFocus();
  }
  function fPause() { F.remain = Math.max(0, F.endAt - Date.now()); F.status = 'paused'; saveF(); nativeFocus(false); keepAwake(false); renderFocus(); }
  function fReset() { F.status = 'idle'; F.remain = 0; saveF(); nativeFocus(false); keepAwake(false); document.title = 'Growza'; renderFocus(); }
  function fSwitch(mode) { F.mode = mode; fReset(); }
  function fSkip() {
    if (F.status === 'idle') { fSwitch(F.mode === 'focus' ? 'break' : 'focus'); return; }
    if (F.mode === 'break') { fSwitch('focus'); return; }
    const elapsed = (F.total || fDur()) - fRemain();
    if (elapsed < 60000) { fSwitch('break'); return; }
    F.total = elapsed;
    fComplete();
  }
  function fComplete() {
    const wasFocus = F.mode === 'focus';
    const mins = Math.round(F.total / 60000) || F.focusMin;
    F.status = 'idle'; F.remain = 0;
    nativeFocus(false); keepAwake(false); document.title = 'Growza';
    chime();
    if (wasFocus) {
      fToday(); F.count++; F.mins += mins; F.mode = 'break'; saveF();
      if (!NATIVE && document.hidden) notify('🎉 Sesi fokus selesai!', `${fmtMin(mins)} fokus. Saatnya istirahat ${F.breakMin} menit.`);
      confetti(80);
      toast(`🍅 ${fmtMin(mins)} fokus selesai! ${praise()}`, 4500);
      logForm({ subjectId: F.subjectId, subId: F.subId, minutes: mins, notes: '' });
    } else {
      F.mode = 'focus'; saveF();
      if (!NATIVE && document.hidden) notify('☕ Istirahat selesai', 'Siap lanjut fokus lagi? 💪');
      toast('☕ Istirahat selesai. Siap lanjut fokus? 💪', 4500);
    }
    if (currentView === 'focus') renderFocus();
  }
  function focusTick() {
    if (F.status !== 'running') return;
    const r = fRemain();
    if (r <= 0) { fComplete(); return; }
    document.title = `${fmtClock(r)} · ${F.mode === 'focus' ? 'Fokus' : 'Istirahat'} — Growza`;
    if (currentView !== 'focus') return;
    const t = $('#fTime'); if (t) t.textContent = fmtClock(r);
    const ring = $('#fRing'); if (ring) ring.style.strokeDashoffset = String(RING_C * (1 - r / (F.total || fDur())));
  }
  const RING_C = 2 * Math.PI * 108;
  function renderFocus() {
    const el = $('#view-focus');
    if (!el || currentView !== 'focus') return;
    fToday();
    const r = fRemain();
    const total = F.status === 'idle' ? fDur() : F.total || fDur();
    const isFocus = F.mode === 'focus';
    const subOpts = () => {
      const s = subjectById(F.subjectId);
      return '<option value="">— (tidak spesifik) —</option>' + (s ? s.subs.map((x) => `<option value="${x.id}" ${x.id === F.subId ? 'selected' : ''}>${x.progress >= 100 ? '✓ ' : ''}${esc(x.name)} (${x.progress}%)</option>`).join('') : '');
    };
    const label = F.status === 'running' ? (isFocus ? 'Sedang fokus… 🔥' : 'Istirahat dulu ☕') : F.status === 'paused' ? 'Dijeda' : isFocus ? 'Siap fokus' : 'Waktunya istirahat';
    const presets = [[25, 5], [50, 10], [90, 15]];
    const [q, by] = quote();
    el.innerHTML = `
      <div class="page-head"><div><h1>⏱️ Mode Fokus</h1><p>Teknik Pomodoro: fokus penuh, lalu istirahat sejenak. Durasi otomatis masuk jurnal.</p></div></div>
      <div class="focus-wrap">
        <div class="card focus-main">
          <div class="tabs"><button class="${isFocus ? 'active' : ''}" data-act="focus-mode" data-k="focus">🎯 Fokus ${F.focusMin}m</button><button class="${!isFocus ? 'active' : ''}" data-act="focus-mode" data-k="break">☕ Istirahat ${F.breakMin}m</button></div>
          <div class="timer ${isFocus ? '' : 'break'}">
            <svg viewBox="0 0 240 240" aria-hidden="true">
              <defs><linearGradient id="tGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#6d5dfc"/><stop offset="1" stop-color="#22c3a6"/></linearGradient></defs>
              <circle class="t-track" cx="120" cy="120" r="108"/>
              <circle class="t-prog" id="fRing" cx="120" cy="120" r="108" stroke-dasharray="${RING_C}" style="stroke-dashoffset:${RING_C * (1 - r / total)}"/>
            </svg>
            <div class="t-center"><div class="t-time" id="fTime">${fmtClock(r)}</div><div class="t-label">${label}</div></div>
          </div>
          <div class="focus-btns">
            <button class="round-btn" data-act="focus-reset" title="Ulang" aria-label="Ulang">↺</button>
            ${F.status === 'running' ? '<button class="btn big" data-act="focus-pause">⏸ Jeda</button>' : `<button class="btn primary big" data-act="focus-start">▶ ${F.status === 'paused' ? 'Lanjut' : 'Mulai'}</button>`}
            <button class="round-btn" data-act="focus-skip" title="${isFocus ? 'Selesai sekarang' : 'Lewati istirahat'}" aria-label="Lewati">⏭</button>
          </div>
          <div class="presets">${presets.map(([f, b]) => `<button class="filter ${F.focusMin === f && F.breakMin === b ? 'active' : ''}" data-act="focus-preset" data-f="${f}" data-b="${b}">${f}/${b}</button>`).join('')}<button class="filter ${presets.some(([f, b]) => F.focusMin === f && F.breakMin === b) ? '' : 'active'}" data-act="focus-custom">⚙️ Atur</button></div>
        </div>
        <div class="grid">
          <div class="card">
            <h3>📚 Apa yang kamu pelajari?</h3>
            <div class="field"><label for="fSubj">Materi pokok</label><select class="input" id="fSubj"><option value="">— Belajar umum —</option>${S.subjects.map((s) => `<option value="${s.id}" ${s.id === F.subjectId ? 'selected' : ''}>${esc(s.emoji)} ${esc(s.name)}</option>`).join('')}</select></div>
            <div class="field"><label for="fSub">Sub materi</label><select class="input" id="fSub">${subOpts()}</select></div>
            <div class="muted small">Saat sesi fokus selesai, form jurnal terbuka dengan durasi & materi sudah terisi.</div>
          </div>
          <div class="card">
            <h3>🍅 Hari Ini</h3>
            <div class="tomatoes">${'🍅'.repeat(Math.min(F.count, 12)) || '<span class="muted small">Belum ada sesi fokus. Ayo mulai yang pertama!</span>'}</div>
            <div class="focus-stat"><span>Sesi fokus selesai</span><strong>${F.count}</strong></div>
            <div class="focus-stat"><span>Waktu fokus (timer)</span><strong>${fmtMin(F.mins)}</strong></div>
            <div class="focus-stat"><span>Total belajar tercatat</span><strong>${fmtMin(minutesOn(today()))} / ${fmtMin(S.targets.dailyMinutes)}</strong></div>
            <div class="tip" style="margin-top:12px">“${esc(q)}” <span class="muted">— ${esc(by)}</span></div>
          </div>
        </div>
      </div>`;
    const subj = $('#fSubj'), sub = $('#fSub');
    subj.addEventListener('change', () => { F.subjectId = subj.value; F.subId = ''; saveF(); sub.innerHTML = subOpts(); });
    sub.addEventListener('change', () => { F.subId = sub.value; saveF(); });
  }
  function focusCustom() {
    openModal({
      title: '⚙️ Atur Durasi',
      submitLabel: 'Simpan',
      body: `<div class="row">
        <div class="field"><label for="cF">Fokus (menit)</label><input class="input" type="number" inputmode="numeric" id="cF" name="f" min="1" max="240" value="${F.focusMin}" /></div>
        <div class="field"><label for="cB">Istirahat (menit)</label><input class="input" type="number" inputmode="numeric" id="cB" name="b" min="1" max="60" value="${F.breakMin}" /></div></div>`,
      onSubmit: (fd) => {
        F.focusMin = clamp(parseInt(fd.get('f'), 10) || 25, 1, 240);
        F.breakMin = clamp(parseInt(fd.get('b'), 10) || 5, 1, 60);
        if (F.status !== 'running') fReset(); else saveF();
        renderFocus();
      },
    });
  }

  // ================= Statistics =================
  let journalTab = 'log';
  let statsMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  function statsHTML() {
    const y = statsMonth.getFullYear(), m = statsMonth.getMonth();
    const mk = monthKey(statsMonth);
    const nDays = new Date(y, m + 1, 0).getDate();
    const days = Array.from({ length: nDays }, (_, i) => `${mk}-${pad(i + 1)}`);
    const mins = days.map(minutesOn);
    const logs = S.logs.filter((l) => l.date.startsWith(mk));
    const total = mins.reduce((a, b) => a + b, 0);
    const active = mins.filter(Boolean).length;
    const doneSubs = allSubs().filter((x) => x.doneAt && x.doneAt.startsWith(mk)).length;
    const goal = S.targets.dailyMinutes || 0;
    const hitDays = goal ? mins.filter((v) => v >= goal).length : 0;
    const max = Math.max(goal * 1.2, ...mins, 30);
    const t = today();
    const bars = days.map((d, i) => {
      const v = mins[i];
      const lbl = (i + 1) % 5 === 0 || i === 0 || d === t ? i + 1 : '';
      return `<div class="mcol ${d === t ? 'today' : ''}" title="${fmtDate(d)}: ${fmtMin(v)}"><div class="mb ${!v ? 'zero' : goal && v >= goal ? 'hit' : ''}" style="height:${v ? Math.max(3, (v / max) * 130) : 2}px"></div><span class="ml">${lbl}</span></div>`;
    }).join('');
    const goalLine = goal ? `<div class="target-line" style="bottom:${16 + (goal / max) * 130}px"><span>target ${fmtMin(goal)}</span></div>` : '';
    // per subject
    const per = {};
    logs.forEach((l) => { const k = subjectById(l.subjectId) ? l.subjectId : ''; per[k] = (per[k] || 0) + (+l.minutes || 0); });
    const perList = Object.entries(per).sort((a, b) => b[1] - a[1]);
    const perHTML = perList.length ? perList.map(([sid, v]) => {
      const s = subjectById(sid);
      return `<div class="hbar" style="--c:${s ? s.color : 'var(--muted)'}"><span class="hb-name">${s ? `${esc(s.emoji)} ${esc(s.name)}` : '📖 Belajar umum'}</span><span class="hb-val">${fmtMin(v)} · ${Math.round((v / total) * 100)}%</span>${barHTML((v / perList[0][1]) * 100, 'thin')}</div>`;
    }).join('') : '<div class="muted small">Belum ada catatan di bulan ini.</div>';
    // weekday pattern
    const wd = [0, 0, 0, 0, 0, 0, 0];
    days.forEach((d, i) => { wd[(parseD(d).getDay() + 6) % 7] += mins[i]; });
    const bestWd = wd.some(Boolean) ? DOW_MON[wd.indexOf(Math.max(...wd))] : '—';
    const bestDay = Math.max(...mins) ? days[mins.indexOf(Math.max(...mins))] : '';
    // 6 month trend
    const months = Array.from({ length: 6 }, (_, i) => new Date(y, m - 5 + i, 1));
    const mTotals = months.map((d) => { const k = monthKey(d); return S.logs.filter((l) => l.date.startsWith(k)).reduce((a, l) => a + (+l.minutes || 0), 0); });
    const mMax = Math.max(...mTotals, 60);
    const prev = mTotals[4];
    const delta = prev ? Math.round(((total - prev) / prev) * 100) : null;
    return `
      <div class="card" style="margin-bottom:18px">
        <div class="card-head">
          <h3>📊 Statistik ${MONTHS[m]} ${y}</h3>
          <div class="month-nav"><button class="icon-btn" data-act="stats-prev" aria-label="Bulan sebelumnya">◀</button><button class="icon-btn" data-act="stats-next" aria-label="Bulan berikutnya">▶</button></div>
        </div>
        <div class="grid grid-4" style="margin-bottom:16px">
          <div class="stat"><div class="stat-ico t-purple">⏱️</div><div><div class="val">${fmtMin(total)}</div><div class="lbl">Total belajar${delta !== null ? ` · <span style="color:${delta >= 0 ? 'var(--ok)' : 'var(--danger)'}">${delta >= 0 ? '▲' : '▼'} ${Math.abs(delta)}%</span>` : ''}</div></div></div>
          <div class="stat"><div class="stat-ico t-green">📅</div><div><div class="val">${active}/${nDays}</div><div class="lbl">Hari aktif</div></div></div>
          <div class="stat"><div class="stat-ico t-orange">🎯</div><div><div class="val">${hitDays} hari</div><div class="lbl">Target harian tercapai</div></div></div>
          <div class="stat"><div class="stat-ico t-pink">✅</div><div><div class="val">${doneSubs}</div><div class="lbl">Sub materi tuntas</div></div></div>
        </div>
        <div class="muted small">Menit belajar per hari</div>
        <div class="mbars">${goalLine}${bars}</div>
      </div>
      <div class="grid grid-2">
        <div class="card"><h3>📚 Waktu per Materi</h3><div class="list">${perHTML}</div></div>
        <div class="card">
          <h3>📈 Tren 6 Bulan</h3>
          <div class="trend">${months.map((d, i) => `<div class="tcol ${i === 5 ? 'cur' : ''}"><span class="tv">${mTotals[i] ? fmtMin(mTotals[i]) : ''}</span><div class="tb" style="height:${Math.max(3, (mTotals[i] / mMax) * 80)}%"></div><span class="tl">${MON[d.getMonth()]}</span></div>`).join('')}</div>
          <div class="focus-stat" style="margin-top:12px"><span>Rata-rata per hari aktif</span><strong>${active ? fmtMin(total / active) : '—'}</strong></div>
          <div class="focus-stat"><span>Hari paling produktif</span><strong>${bestWd}</strong></div>
          <div class="focus-stat"><span>Rekor harian bulan ini</span><strong>${bestDay ? `${fmtMin(Math.max(...mins))} (${fmtShort(bestDay)})` : '—'}</strong></div>
          <div class="focus-stat"><span>Jumlah sesi</span><strong>${logs.length}</strong></div>
        </div>
      </div>`;
  }

  // ================= Quick log (dashboard) =================
  function quickLogHTML() {
    if (!S.subjects.length) return '';
    const last = {};
    S.logs.forEach((l) => { if (l.subjectId && (!last[l.subjectId] || l.date > last[l.subjectId].date)) last[l.subjectId] = l; });
    const order = [...S.subjects].filter((s) => subjProgress(s) < 100 || !s.subs.length)
      .sort((a, b) => ((last[b.id] && last[b.id].date) || '').localeCompare((last[a.id] && last[a.id].date) || '')).slice(0, 6);
    return `<div style="margin-bottom:18px">
      <div style="font-weight:700;margin:0 2px 8px">⚡ Catat cepat</div>
      <div class="quick">
        <button class="quick-btn" data-act="goto" data-view="focus" style="--c:var(--accent)"><span class="qi">⏱️</span><span>Mulai fokus<small>${F.focusMin} menit Pomodoro</small></span></button>
        ${order.map((s) => {
          const l = last[s.id];
          const sub = l && s.subs.find((x) => x.id === l.subId && x.progress < 100);
          return `<button class="quick-btn" data-act="new-log" data-sid="${s.id}" ${sub ? `data-subid="${sub.id}"` : ''} style="--c:${s.color}"><span class="qi">${esc(s.emoji)}</span><span>${esc(s.name)}<small>${sub ? esc(sub.name) : `${subjProgress(s)}% selesai`}</small></span></button>`;
        }).join('')}
      </div></div>`;
  }

  // ================= Boot =================
  applyTheme();
  S.seenBadges = S.seenBadges || [];
  if (!S.seenBadges.length) S.seenBadges = BADGES.filter((b) => b.test()).map((b) => b.id);
  prevMap = snapshotMap();
  function handleHash() {
    const h = location.hash.slice(1);
    if (h === 'catat') { try { history.replaceState(null, '', '#' + HASH[currentView]); } catch { /* ignore */ } logForm(); return true; }
    const v = Object.keys(HASH).find((k) => HASH[k] === h);
    if (v && v !== currentView) { go(v); return true; }
    return false;
  }
  if (location.hash === '#catat') { render(); handleHash(); } else if (!handleHash()) render();
  window.addEventListener('hashchange', handleHash);
  window.growzaOpen = (h) => { location.hash = h; handleHash(); };
  setInterval(focusTick, 1000);
  focusTick();
  if (F.status === 'running') keepAwake(true);
  window.addEventListener('online', () => scheduleSync(500));
  if (syncOn()) setTimeout(() => syncNow(false), 1200);
  setInterval(() => { if (!document.hidden) scheduleSync(100); }, 5 * 60000);
  setInterval(reminderTick, 30000);
  setTimeout(reminderTick, 1500);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      reminderTick(); focusTick(); scheduleSync(300);
      if (currentView === 'dashboard') renderDashboard();
      if (F.status === 'running') { wakeLock = null; keepAwake(true); }
    }
  });
  syncNative();
  if (!NATIVE && 'serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(() => { /* offline mode unavailable */ });
  }
})();
