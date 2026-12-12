(function () {
  'use strict';

  /* ══════ РЕЗЕРВНАЯ КОНФИГУРАЦИЯ (если data.json не загрузился) ══════ */
  const DEFAULT_CONFIG = {
    seasonYear: 2026,
    basePrice: 5000,
    durations: [
      { minutes: 15, label: '15 минут', surcharge: 0 },
      { minutes: 30, label: '30 минут', surcharge: 4000 },
      { minutes: 45, label: '45 минут', surcharge: 10000 }
    ],
    specialPricing: {
      dec31Day:   { price: 30000,  fromHour: 12, toHour: 20 },
      dec31Night: { price: 100000, fromHour: 20, toHour: 2 }
    },
    timeSlots: {
      standard: ['09:00', '10:30', '12:00', '13:30', '15:00', '16:30', '18:00', '19:30', '21:00', '22:30'],
      dec31: [
        { time: '12:00', label: '12:00', nextDay: false },
        { time: '13:30', label: '13:30', nextDay: false },
        { time: '15:00', label: '15:00', nextDay: false },
        { time: '16:30', label: '16:30', nextDay: false },
        { time: '18:00', label: '18:00', nextDay: false },
        { time: '19:30', label: '19:30', nextDay: false },
        { time: '20:00', label: '20:00', nextDay: false },
        { time: '21:30', label: '21:30', nextDay: false },
        { time: '23:00', label: '23:00', nextDay: false },
        { time: '00:30', label: '00:30 · 1 янв', nextDay: true },
        { time: '02:00', label: '02:00 · 1 янв', nextDay: true }
      ]
    },
    multipliers: {
      dates: [
        { month: 11, from: 1,  to: 20, mult: 1.0  },
        { month: 11, from: 21, to: 28, mult: 1.3  },
        { month: 11, from: 29, to: 30, mult: 1.5  },
        { month: 0,  from: 1,  to: 7,  mult: 1.5  },
        { month: 0,  from: 8,  to: 14, mult: 1.15 }
      ],
      times: { morning: 0.9, day: 1.0, evening: 1.15, late: 1.3 }
    },
    contacts: {
      telegram: 'https://t.me/lipochkins',
      max: 'https://max.ru/u/f9LHodD0cOIh5UgsGoZZNxRrkmh-Mtqy51iG6wAUvC5leIFnaqirxxOY1AU'
    }
  };

  const DOW_SHORT = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
  const MON_SHORT = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
  const DOW_FULL  = ['воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота'];
  const MON_FULL  = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];

  const nf = new Intl.NumberFormat('ru-RU');

  let CONFIG = null;
  const state = {
    dates: [],
    dateKey: null,
    dateObj: null,
    timeSlot: null,
    duration: 30
  };

  const $  = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

  /* ══════ УТИЛИТЫ ══════ */
  const pad = n => String(n).padStart(2, '0');
  const keyOf = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());

  function hash(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0) / 4294967295;
  }

  function plural(n, one, few, many) {
    const m10 = n % 10, m100 = n % 100;
    if (m10 === 1 && m100 !== 11) return one;
    if (m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20)) return few;
    return many;
  }

  /* ══════ ЗАГРУЗКА JSON ══════ */
  async function loadConfig() {
    try {
      const res = await fetch('data.json', { cache: 'no-cache' });
      if (!res.ok) throw new Error('fetch failed');
      const data = await res.json();
      CONFIG = Object.assign({}, DEFAULT_CONFIG, data);
    } catch (e) {
      CONFIG = DEFAULT_CONFIG;
    }
  }

  /* ══════ СЕЗОН ══════ */
  function buildSeason() {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    let year = CONFIG.seasonYear || today.getFullYear();
    // Если сезон уже закончился — сдвигаем вперёд
    while (new Date(year + 1, 0, 14) < today) year++;

    const start = new Date(year, 11, 1);   // 1 декабря
    const end   = new Date(year + 1, 0, 14); // 14 января

    const from = today > start ? today : start;
    const list = [];
    const cursor = new Date(from);

    while (cursor <= end) {
      list.push(new Date(cursor));
      cursor.setDate(cursor.getDate() + 1);
    }
    return list;
  }

  /* ══════ ЦЕНООБРАЗОВАНИЕ ══════ */
  function getDurationSurcharge(minutes) {
    const d = CONFIG.durations.find(x => x.minutes === minutes);
    return d ? d.surcharge : 0;
  }

  function getDateMultiplier(d) {
    const m = d.getMonth(), day = d.getDate();
    const rule = CONFIG.multipliers.dates.find(r => r.month === m && day >= r.from && day <= r.to);
    return rule ? rule.mult : 1;
  }

  function getTimeMultiplier(t) {
    const h = parseInt(t.slice(0, 2), 10);
    const tm = CONFIG.multipliers.times;
    if (h < 12) return tm.morning;
    if (h < 17) return tm.day;
    if (h < 20) return tm.evening;
    return tm.late;
  }

  function isDec31(dateObj) {
    return dateObj.getMonth() === 11 && dateObj.getDate() === 31;
  }

  function calcPrice(dateObj, timeSlot) {
    const surcharge = getDurationSurcharge(state.duration);

    if (isDec31(dateObj)) {
      const h = parseInt(timeSlot.time.slice(0, 2), 10);
      const night = CONFIG.specialPricing.dec31Night;
      const day   = CONFIG.specialPricing.dec31Day;

      if (timeSlot.nextDay || h >= night.fromHour || h < night.toHour) {
        return night.price + surcharge;
      }
      if (h >= day.fromHour) {
        return day.price + surcharge;
      }
    }

    const raw = CONFIG.basePrice * getDateMultiplier(dateObj) * getTimeMultiplier(timeSlot.time) + surcharge;
    return Math.round(raw / 100) * 100;
  }

  /* ══════ СЛОТЫ ══════ */
  function getTimeSlots(dateObj) {
    if (isDec31(dateObj)) return CONFIG.timeSlots.dec31;
    return CONFIG.timeSlots.standard.map(t => ({ time: t, label: t, nextDay: false }));
  }

  function slotStatus(dateObj, slot) {
    const [h, mi] = slot.time.split(':').map(Number);
    const slotDate = new Date(dateObj);
    if (slot.nextDay) slotDate.setDate(slotDate.getDate() + 1);
    slotDate.setHours(h, mi, 0, 0);

    if (slotDate.getTime() <= Date.now()) return 'past';

    const key = keyOf(dateObj) + '|' + slot.time + (slot.nextDay ? '|n' : '');
    const threshold = isDec31(dateObj) ? 0.15 : 0.3;
    return hash(key) < threshold ? 'busy' : 'free';
  }

  /* ══════ ДАТЫ ══════ */
  function renderDates() {
    const scroller = $('#dateScroller');
    if (!scroller) return;
    scroller.innerHTML = '';
    state.dates = buildSeason();

    state.dates.forEach(d => {
      const key = keyOf(d);
      const btn = document.createElement('button');
      btn.className = 'date-chip';
      btn.dataset.key = key;
      btn.type = 'button';

      let badge = '';
      if (isDec31(d)) badge = '<span class="dc-badge">хит</span>';

      btn.innerHTML =
        '<span class="dc-dow">' + DOW_SHORT[d.getDay()] + '</span>' +
        '<span class="dc-day">' + d.getDate() + '</span>' +
        '<span class="dc-mon">' + MON_SHORT[d.getMonth()] + '</span>' +
        badge;

      btn.addEventListener('click', () => selectDate(d, key, btn));
      scroller.appendChild(btn);
    });

    const firstFree = state.dates.find(d =>
      getTimeSlots(d).some(s => slotStatus(d, s) === 'free')
    );

    if (firstFree) {
      const k = keyOf(firstFree);
      const chip = scroller.querySelector('[data-key="' + k + '"]');
      selectDate(firstFree, k, chip);
    } else {
      renderTimes();
    }
  }

  function selectDate(dateObj, key, chipEl) {
    state.dateKey = key;
    state.dateObj = dateObj;
    state.timeSlot = null;

    $$('.date-chip').forEach(c => c.classList.toggle('active', c === chipEl));
    if (chipEl) chipEl.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });

    renderTimes();
    updateSummary();
  }

  /* ══════ ВРЕМЯ ══════ */
  function renderTimes() {
    const box = $('#times');
    if (!box) return;
    box.innerHTML = '';

    if (!state.dateObj) {
      box.innerHTML = '<div class="times-hint">Сначала выберите дату</div>';
      return;
    }

    const slots = getTimeSlots(state.dateObj);
    let hasFree = false;

    slots.forEach(slot => {
      const status = slotStatus(state.dateObj, slot);
      const available = status === 'free';
      const price = calcPrice(state.dateObj, slot);

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'time-chip' + (!available ? ' busy' : '');

      btn.innerHTML =
        '<span class="tc-time">' + slot.label + '</span>' +
        '<span class="tc-price">' + (available ? nf.format(price) + ' ₽' : 'занято') + '</span>';

      if (available) {
        hasFree = true;
        if (state.timeSlot && state.timeSlot.time === slot.time && state.timeSlot.nextDay === slot.nextDay) {
          btn.classList.add('active');
        }
        btn.addEventListener('click', () => {
          state.timeSlot = slot;
          $$('.time-chip').forEach(c => c.classList.toggle('active', c === btn));
          updateSummary();
        });
      } else {
        btn.disabled = true;
      }

      box.appendChild(btn);
    });

    if (!hasFree) {
      const hint = document.createElement('div');
      hint.className = 'times-hint';
      hint.textContent = 'На эту дату всё занято — выберите другой день';
      box.appendChild(hint);
    }
  }

  /* ══════ ИТОГ ══════ */
  let lastPrice = 0;

  function formatVisitDate(dateObj, nextDay) {
    const d = new Date(dateObj);
    if (nextDay) d.setDate(d.getDate() + 1);
    return d.getDate() + ' ' + MON_FULL[d.getMonth()] + ' ' + d.getFullYear();
  }

  function formatSummaryDate(dateObj, nextDay) {
    if (!nextDay) return formatVisitDate(dateObj, false);
    return formatVisitDate(dateObj, false) + ' → ' + formatVisitDate(dateObj, true);
  }

  function updateSummary() {
    const sum = $('#summary');
    if (!sum) return;

    if (!state.dateObj || !state.timeSlot) {
      sum.className = 'summary empty';
      sum.innerHTML = '<span>Выберите дату и время — покажем стоимость и передадим заявку менеджеру</span>';
      lastPrice = 0;
      return;
    }

    const price = calcPrice(state.dateObj, state.timeSlot);
    const dateText = formatSummaryDate(state.dateObj, state.timeSlot.nextDay);
    const durText = state.duration + ' ' + plural(state.duration, 'минута', 'минуты', 'минут');

    sum.className = 'summary';
    sum.innerHTML =
      '<div class="sum-info">' +
        '<div class="sum-date">' + dateText + '</div>' +
        '<div class="sum-meta">' + state.timeSlot.time + ' · ' + durText + ' · Дед Мороз</div>' +
      '</div>' +
      '<div class="sum-right">' +
        '<div class="sum-price"><span id="priceVal">' + nf.format(lastPrice) + '</span> <small>₽</small></div>' +
        '<div class="sum-actions">' +
          '<button class="btn btn-primary btn-sm" data-order="tg">Telegram</button>' +
          '<button class="btn btn-ghost btn-sm" data-order="max">MAX</button>' +
        '</div>' +
      '</div>';

    animateNumber($('#priceVal'), lastPrice, price);
    lastPrice = price;
  }

  function animateNumber(el, from, to) {
    if (!el) return;
    if (from === to || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      el.textContent = nf.format(to);
      return;
    }
    const dur = 500;
    const start = performance.now();
    function step(now) {
      const p = Math.min(1, (now - start) / dur);
      const eased = 1 - Math.pow(1 - p, 3);
      el.textContent = nf.format(Math.round(from + (to - from) * eased));
      if (p < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }

  /* ══════ ЗАЯВКА ══════ */
  function buildOrderText(preset) {
    if (preset === 'offer') {
      return 'Заявка: Дед Мороз с айфоном\nХочу узнать детали спецпредложения и забронировать дату.';
    }
    if (!state.dateObj || !state.timeSlot) {
      return 'Здравствуйте! Хочу вызвать Деда Мороза. Подскажите свободные даты, пожалуйста.';
    }

    const price = calcPrice(state.dateObj, state.timeSlot);
    const dateText = formatSummaryDate(state.dateObj, state.timeSlot.nextDay);

    return 'Заявка на вызов Деда Мороза\n' +
      'Дата: ' + dateText + '\n' +
      'Время: ' + state.timeSlot.time + '\n' +
      'Длительность: ' + state.duration + ' ' + plural(state.duration, 'минута', 'минуты', 'минут') + '\n' +
      'Стоимость: ' + nf.format(price) + ' ₽\n\n' +
      'Подтвердите, пожалуйста, бронь.';
  }

  async function copyText(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (e) {}
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.cssText = 'position:fixed;opacity:0;pointer-events:none;';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch (e) { return false; }
  }

  function showToast(msg) {
    const t = $('#toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(t._timer);
    t._timer = setTimeout(() => t.classList.remove('show'), 3600);
  }

  async function makeOrder(via, preset) {
    const text = buildOrderText(preset);
    const copied = await copyText(text);

    if (copied) showToast('Заявка скопирована — вставьте её в чат');
    else showToast('Открываем мессенджер — напишите нам');

    const url = via === 'max' ? CONFIG.contacts.max : CONFIG.contacts.telegram;
    setTimeout(() => window.open(url, '_blank', 'noopener'), 250);
  }

  /* ══════ НАВИГАЦИЯ ══════ */
  function initNav() {
    const nav = $('#nav');
    if (!nav) return;
    const onScroll = () => nav.classList.toggle('scrolled', window.scrollY > 30);
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  }

  /* ══════ REVEAL ══════ */
  function initReveal() {
    const items = $$('.reveal, .reveal-scale');
    if (!('IntersectionObserver' in window)) {
      items.forEach(el => el.classList.add('in'));
      return;
    }
    const io = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          entry.target.classList.add('in');
          io.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -60px 0px' });
    items.forEach(el => io.observe(el));
  }

  /* ══════ СНЕГ ══════ */
  function initSnow() {
    const canvas = $('#snow');
    if (!canvas) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      canvas.style.display = 'none';
      return;
    }
    const ctx = canvas.getContext('2d');
    let w = 0, h = 0, dpr = 1;
    const flakes = [];

    function makeFlake(initial) {
      const depth = Math.random();
      return {
        x: Math.random() * w,
        y: initial ? Math.random() * h : -30 * dpr,
        r: (0.7 + depth * 2.6) * dpr,
        vy: (0.22 + depth * 0.9) * dpr,
        vx: (Math.random() - 0.5) * 0.4 * dpr,
        alpha: 0.1 + depth * 0.55,
        phase: Math.random() * Math.PI * 2,
        speed: 0.006 + Math.random() * 0.012
      };
    }

    function resize() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = canvas.width  = Math.floor(window.innerWidth  * dpr);
      h = canvas.height = Math.floor(window.innerHeight * dpr);
      canvas.style.width  = window.innerWidth  + 'px';
      canvas.style.height = window.innerHeight + 'px';
      const count = Math.min(180, Math.round((window.innerWidth * window.innerHeight) / 16000));
      flakes.length = 0;
      for (let i = 0; i < count; i++) flakes.push(makeFlake(true));
    }

    let rafId = null;
    function loop() {
      ctx.clearRect(0, 0, w, h);
      for (let i = 0; i < flakes.length; i++) {
        const f = flakes[i];
        f.phase += f.speed;
        f.y += f.vy;
        f.x += f.vx + Math.sin(f.phase) * 0.4 * dpr;
        if (f.y > h + 20 * dpr) { f.y = -20 * dpr; f.x = Math.random() * w; }
        if (f.x > w + 20 * dpr) f.x = -20 * dpr;
        if (f.x < -20 * dpr) f.x = w + 20 * dpr;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(245,238,229,' + f.alpha + ')';
        ctx.fill();
      }
      rafId = requestAnimationFrame(loop);
    }

    let rt = null;
    window.addEventListener('resize', () => {
      clearTimeout(rt);
      rt = setTimeout(resize, 180);
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { if (rafId) cancelAnimationFrame(rafId); rafId = null; }
      else if (!rafId) loop();
    });

    resize();
    loop();
  }

  /* ══════ ИНИЦИАЛИЗАЦИЯ ══════ */
  document.addEventListener('DOMContentLoaded', async () => {
    await loadConfig();

    const durationEl = $('#duration');
    if (durationEl) {
      durationEl.addEventListener('click', (e) => {
        const btn = e.target.closest('.seg');
        if (!btn) return;
        state.duration = parseInt(btn.dataset.dur, 10);
        $$('#duration .seg').forEach(s => s.classList.toggle('active', s === btn));
        renderTimes();
        updateSummary();
      });
    }

    document.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-order]');
      if (!btn) return;
      e.preventDefault();
      makeOrder(btn.dataset.order, btn.dataset.preset);
    });

    renderDates();
    initNav();
    initReveal();
    initSnow();
  });
})();
