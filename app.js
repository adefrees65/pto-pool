/* Draws the page. The PTO rules live in planner.js. */
(function () {
  const P = Planner, KEY = 'pto-pool-v1', $ = id => document.getElementById(id);
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const NAMES = { pto: 'PTO', flex: 'Flex day', remote: 'Remote', off: 'Holiday', earn: 'Work, earn flex', work: 'Workday', weekend: 'Weekend' };
  const ICONS = { pto: 'ring', flex: 'sun', remote: 'laptop', off: 'flag', earn: 'plus' };
  const show = (d, opts) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', ...opts });
  const long = d => show(d, { year: 'numeric' });
  const num = n => +n.toFixed(1);
  const hrs = n => `${num(n)} ${Math.abs(num(n)) === 1 ? 'hour' : 'hours'}`;
  const left = n => n < 0 ? `${hrs(-n)} below zero` : `${hrs(n)} left`;
  const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

  function el(tag, props, ...kids) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) if (k in node) node[k] = v; else node.setAttribute(k, v);
    node.append(...kids.filter(k => k !== null && k !== undefined));
    return node;
  }
  function svg(tag, attrs, ...kids) {
    const n = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    n.append(...kids);
    return n;
  }
  const icon = type => ICONS[type] ? svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, svg('use', { href: '#' + ICONS[type] })) : null;

  let plan, isSample, result, allMonths = false, timer;

  function say(text) {
    $('status').textContent = text; clearTimeout(timer);
    if (text) timer = setTimeout(() => { $('status').textContent = ''; }, 5000);
  }
  function load() {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY));
      if (saved && !(saved.sample && saved.plan.settings.asOf !== today)) { plan = P.readPlan(saved.plan); isSample = !!saved.sample; return; }
    } catch (e) { /* unreadable or blocked storage: show the sample */ }
    plan = P.samplePlan(today); isSample = true;
  }
  function store() {
    try { localStorage.setItem(KEY, JSON.stringify({ plan, sample: isSample })); }
    catch (e) { say("This browser won't keep your plan. Save a copy before you close the page."); }
  }
  /* Redraws one area and puts the keyboard focus back where it was. */
  function redraw(box, ...kids) {
    const key = box.contains(document.activeElement) && document.activeElement.dataset.key;
    box.replaceChildren(...kids.filter(Boolean));
    if (key) { const again = box.querySelector(`[data-key="${CSS.escape(key)}"]`); if (again) again.focus({ preventScroll: true }); }
  }
  const counted = () => plan.trips.filter(t => !t.skip && !P.checkTrip(t, plan));

  function drawAnswer() {
    const live = counted(), s = result.short;
    if (s) {
      const t = live.find(x => s.date >= x.start && s.date <= x.end), n = Math.ceil(s.hours / plan.settings.hoursPerDay);
      $('headline').replaceChildren(t ? el('a', { href: '#card-' + t.id }, `${t.name || 'Your trip'} is ${hrs(s.hours)} short`) : `You're ${hrs(s.hours)} short on ${long(s.date)}`);
      $('detail').textContent = `Make ${count(n, 'PTO day')} flex or remote by ${show(s.date)}, or ${t ? 'go' : 'take it'} later.`;
      return;
    }
    const ends = result.days.filter(x => x.date.endsWith('-12-31')), last = ends[ends.length - 1];
    const back = plan.settings.balance >= 0 ? '' : result.backAbove ? `You're back above zero on ${long(result.backAbove)}. ` : '';
    $('headline').textContent = live.length ? 'Your trips fit' : 'Where to first?';
    $('detail').textContent = `${back}${live.length ? "You'd end" : 'With no trips, you end'} ${last.date.slice(0, 4)} with ${left(last.balance).replace(' left', ' in the pool')}.`;
  }

  /* The pool. Water level is the balance, the floor is zero, and each ring floats where a trip leaves you. */
  function drawPool() {
    const box = $('pool'), W = box.clientWidth, small = W < 700, days = result.days, vals = days.map(d => d.balance);
    let lo = Math.min(0, ...vals), hi = Math.max(8, ...vals);
    const step = [4, 10, 20, 40, 80, 100, 200, 400, 1000, 5000].find(s => (hi - lo) / s <= 4) || (hi - lo) / 4;
    hi = Math.max(hi * 1.12, step);
    const T = small ? 24 : 66, H = small ? 316 : 420, F = 40, L = small ? 58 : Math.max(76, (W - 1200) / 2 + 60), R = small ? 14 : 48;
    const pad = lo < 0 ? 12 : 0;
    const x = i => L + i / Math.max(1, days.length - 1) * (W - L - R), y = v => T + (hi - v) / (hi - lo) * (H - T - F - pad);
    const at = d => Math.max(0, Math.min(days.length - 1, Math.round((Date.parse(d) - Date.parse(days[0].date)) / 864e5)));
    const last = days[days.length - 1], floor = y(0);
    const s = svg('svg', { viewBox: `0 0 ${W} ${H}`, height: H, role: 'img', tabindex: 0, 'aria-label': `Your PTO from ${long(days[0].date)} to ${long(last.date)}. Lowest point: ${left(Math.min(...vals))}. At the end: ${left(last.balance)}. Use the arrow keys to read it week by week.` });
    const path = f => days.map((d, i) => i ? `H${x(i).toFixed(1)}V${y(f(d.balance)).toFixed(1)}` : `M0 ${y(f(d.balance)).toFixed(1)}`).join('') + `H${W}`;
    const water = path(v => Math.max(0, v));
    s.append(svg('defs', {},
      svg('pattern', { id: 'tiles', width: 26, height: 26, patternUnits: 'userSpaceOnUse', y: T }, svg('path', { d: 'M0 0H26M0 0V26', stroke: '#fff', 'stroke-width': 3 })),
      svg('linearGradient', { id: 'depth', x1: 0, x2: 0, y1: T, y2: floor, gradientUnits: 'userSpaceOnUse' }, svg('stop', { offset: 0, 'stop-color': '#7adfe9' }), svg('stop', { offset: 1, 'stop-color': '#1f9fc6' })),
      svg('pattern', { id: 'ripples', width: 190, height: 84, patternUnits: 'userSpaceOnUse' }, svg('path', { d: 'M12 22q9-8 18 0t18 0 18 0M104 60q8-7 16 0t16 0M150 14q7-6 14 0t14 0M30 74q7-6 14 0', fill: 'none', stroke: '#fff', 'stroke-width': 2.5, 'stroke-linecap': 'round', opacity: .5 })),
      svg('pattern', { id: 'hole', width: 12, height: 12, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' }, svg('rect', { width: 12, height: 12, fill: '#fff' }), svg('rect', { width: 6, height: 12, fill: '#e8412f' }))));
    s.append(svg('rect', { y: T, width: W, height: floor - T, fill: '#d5f0f3' }), svg('rect', { y: T, width: W, height: floor - T, fill: 'url(#tiles)' }));
    const area = `${water}V${floor}H0Z`;
    s.append(svg('path', { d: area, fill: 'url(#depth)' }), svg('path', { d: area, fill: 'url(#tiles)', opacity: .16 }), svg('path', { d: area, fill: 'url(#ripples)' }), svg('path', { d: water, fill: 'none', stroke: '#fff', 'stroke-width': 4, 'stroke-linejoin': 'round' }));
    s.append(svg('rect', { y: floor, width: W, height: H - floor, fill: '#0c2a4d' }), svg('rect', { y: T - 9, width: W, height: 9, fill: '#b9cfd8' }), svg('rect', { y: T - 9, width: W, height: 4, fill: '#e3edf0' }));
    if (lo < 0) s.append(svg('path', { d: `${path(v => Math.min(0, v))}V${floor}H0Z`, fill: 'url(#hole)' }));

    for (let v = Math.floor(hi / step) * step; v >= 0; v -= step) {
      const w = small ? 38 : 50, ty = Math.min(y(v), floor - 16), tx = L - w - 8;
      s.append(svg('rect', { x: tx, y: Math.max(T + 4, ty - 13), width: w, height: 26, rx: 3, fill: '#fff', stroke: '#0c2a4d', 'stroke-width': 1.5 }), svg('text', { x: tx + w / 2, y: Math.max(T + 4, ty - 13) + 18, 'text-anchor': 'middle' }, `${num(v)}${small ? '' : ' hr'}`));
    }
    const every = Math.ceil(days.length / 30.4 / Math.max(2, Math.floor((W - L - R) / 58)));
    let m = 0;
    days.forEach((d, i) => { if (d.date.endsWith('-01') && m++ % every === 0 && x(i) < W - 34) { const t = svg('text', { x: x(i), y: H - 11 }, show(d.date, { day: undefined })); t.style.fill = '#fff'; s.append(t); } });

    const ends = [-1e3, -1e3];
    counted().sort((a, b) => a.start < b.start ? -1 : 1).forEach(t => {
      const i = at(t.end), cx = x(i), v = days[i].balance, cy = v < 0 ? y(v) - 4 : y(v), size = small ? 30 : 40;
      const max = small ? 16 : 26, name = t.name.length > max ? t.name.slice(0, max - 1).trim() + '…' : t.name, w = name.length * 7.6;
      const nx = Math.max(12, Math.min(cx - w / 2, W - w - 12)), row = nx > ends[1] + 12 ? 1 : nx > ends[0] + 12 ? 0 : -1;
      if (!small) s.append(svg('path', { d: `M${cx} ${row === 0 ? 22 : 44}V${cy - size / 2}`, stroke: '#0c2a4d', 'stroke-width': 1.5, 'stroke-dasharray': '2 5', 'stroke-linecap': 'round' }));
      if (!small && row >= 0) { ends[row] = nx + w; s.append(svg('text', { x: nx, y: row ? 40 : 18 }, name)); }
      s.append(svg('use', { href: '#ring', x: cx - size / 2, y: cy - size / 2, width: size, height: size }));
    });

    const cross = svg('line', { y1: T, y2: H - F, stroke: '#0c2a4d', 'stroke-width': 2, visibility: 'hidden' }), tip = el('div', { className: 'tip', hidden: true });
    s.append(cross);
    let pos = 0;
    const point = i => {
      pos = Math.max(0, Math.min(days.length - 1, i));
      const d = days[pos];
      for (const k of ['x1', 'x2']) cross.setAttribute(k, x(pos));
      cross.setAttribute('visibility', 'visible');
      tip.replaceChildren(el('b', {}, left(d.balance)), long(d.date) + (ICONS[d.type] ? `, ${NAMES[d.type]}` : ''));
      tip.hidden = false;
      tip.style.left = Math.max(8, x(pos) + 14 + tip.offsetWidth > W ? x(pos) - tip.offsetWidth - 14 : x(pos) + 14) + 'px';
      tip.style.top = T + 10 + 'px';
    };
    const hide = () => { tip.hidden = true; cross.setAttribute('visibility', 'hidden'); };
    s.addEventListener('pointermove', e => point(Math.round((e.clientX - s.getBoundingClientRect().left - L) / (W - L - R) * (days.length - 1))));
    s.addEventListener('pointerleave', hide); s.addEventListener('blur', hide);
    s.addEventListener('focus', () => { if (s.matches(':focus-visible')) point(pos); });
    s.addEventListener('keydown', e => { const by = { ArrowRight: 7, ArrowLeft: -7 }[e.key]; if (by) { e.preventDefault(); point(pos + by); } });
    box.replaceChildren(s, tip);
  }

  const head = () => ['S', 'M', 'T', 'W', 'T', 'F', 'S'].map(d => el('span', { ariaHidden: 'true' }, d));
  function tile(r, big) {
    const type = r.flexShort ? 'pto' : r.type, holiday = plan.holidays.find(h => h.date === r.date);
    const b = el('button', { type: 'button', 'data-key': r.date, className: `day ${type}${r.under ? ' dry' : ''}`, title: holiday ? holiday.name : '',
      ariaLabel: `${show(r.date, { weekday: 'long', month: 'long' })}: ${r.flexShort ? 'flex day you will not have yet, counted as PTO' : NAMES[r.type]}${holiday ? `, ${holiday.name}` : ''}. ${left(r.balance)}. Tap to change.` },
      big && r.date.endsWith('-01') ? show(r.date) : String(+r.date.slice(8)), icon(type));
    if (big && P.dow(r.date) === 5) b.append(el('small', {}, String(num(r.balance)), el('span', {}, r.balance < 0 ? ' hr' : ' left')));
    b.onclick = () => {
      const d = r.date, inside = t => d >= t.start && d <= t.end;
      if (!big && plan.trips.some(t => t.skip && inside(t)) && !plan.trips.some(t => !t.skip && inside(t))) return say("That day is in a maybe trip. Change it up in Trips.");
      plan = P.tapDay(plan, d); update();
      const after = (big ? result.trips.flatMap(t => t.days) : result.days).find(x => x.date === d);
      say(`${show(d)}: ${after.flexShort ? "Flex, but you won't have one by then, so it counts as PTO" : NAMES[after.type]}`);
    };
    return b;
  }

  const outs = new Map();
  function buildTrips() {
    outs.clear();
    $('trips').replaceChildren(...plan.trips.map(t => {
      const out = el('div'), start = el('input', { type: 'date', value: t.start, ariaLabel: 'First day' }), end = el('input', { type: 'date', value: t.end, ariaLabel: 'Last day' });
      outs.set(t.id, out);
      const edit = change => { plan = P.changeTrip(plan, t.id, change); update(); };
      start.onchange = () => { edit({ start: start.value }); end.value = plan.trips.find(x => x.id === t.id).end; };
      end.onchange = () => edit({ end: end.value });
      const fill = (use, text) => el('button', { type: 'button', onclick: () => { plan = P.fillTrip(plan, t.id, use); update(); } }, text);
      return el('article', { id: 'card-' + t.id, tabIndex: -1 },
        el('input', { className: 'title', id: 'name-' + t.id, value: t.name, maxLength: 60, ariaLabel: 'Trip name', placeholder: 'Name this trip', oninput: e => edit({ name: e.target.value }) }),
        el('div', { className: 'dates' }, start, 'to', end), out,
        el('div', { className: 'tools' },
          fill('pto', 'All PTO'), fill('remote', 'All remote'),
          el('label', { className: 'check' }, el('input', { type: 'checkbox', checked: !!t.skip, onchange: e => edit({ skip: e.target.checked }) }), "Just a maybe"),
          el('button', { type: 'button', className: 'rm', ariaLabel: `Remove ${t.name || 'this trip'}`, onclick: () => { plan = P.changeTrip(plan, t.id, null); buildTrips(); update(); $('add').focus(); } }, 'Remove')));
    }));
    if (!plan.trips.length) $('trips').append(el('p', { className: 'empty' }, 'Nothing planned yet. Add a trip, pick the dates, and see what it does to the pool.'));
  }
  function drawTrips() {
    plan.trips.forEach((t, i) => {
      const out = outs.get(t.id), r = result.trips[i], error = P.checkTrip(t, plan);
      if (error) {
        const over = P.isDate(t.end) && t.end >= t.start && t.end < plan.settings.asOf;
        return redraw(out, el('p', { className: 'verdict' }, over ? "This trip is over, so it isn't counted." : error.replace(/\d{4}-\d\d-\d\d/g, long)));
      }
      const hurts = t.skip && !r.short && r.wouldShort && (!result.short || r.wouldShort.hours > result.short.hours);
      const used = [r.ptoHours ? `${hrs(r.ptoHours)} of PTO` : 'no PTO', r.flexDays ? count(r.flexDays, 'flex day') : null].filter(Boolean).join(' and ');
      const grid = el('div', { className: 'week' }, ...head()), map = new Map(r.days.map(d => [d.date, d]));
      const from = P.addDays(t.start, -P.dow(t.start)), to = P.addDays(t.end, 6 - P.dow(t.end));
      for (let d = from; d <= to; d = P.addDays(d, 1)) {
        const day = map.get(d);
        grid.append(!day || day.type === 'weekend' ? el('div', { className: 'day ' + (day ? 'weekend' : 'out') }, String(+d.slice(8))) : tile(day, true));
      }
      redraw(out, el('p', { className: 'verdict' },
        el('b', { className: r.short || hurts ? 'bad' : '' }, r.short ? `${hrs(r.short)} short. ` : hurts ? 'Leaves another trip short. ' : t.skip ? 'It would fit. ' : 'It fits. '),
        `Uses ${used}${r.short ? '' : `, ${left(r.after)} after`}.`,
        r.flexShort ? ` You won't have ${r.flexShort === 1 ? 'one' : r.flexShort} of these flex days by then, so ${r.flexShort === 1 ? 'it counts' : 'they count'} as PTO.` : null), grid);
    });
  }

  function drawYear() {
    const months = [...new Set(result.days.map(d => d.date.slice(0, 7)))], map = new Map(result.days.map(d => [d.date, d]));
    const long12 = months.length > 14 && !allMonths;
    $('more').hidden = !long12;
    redraw($('months'), ...(long12 ? months.slice(0, 12) : months).map(m => {
      const grid = el('div', { className: 'week' }, ...head());
      let last;
      for (let d = m + '-01'; d.startsWith(m); d = P.addDays(d, 1)) {
        const r = map.get(d), node = r ? tile(r, false) : el('div', { className: 'day gone' }, String(+d.slice(8)));
        if (d.endsWith('-01')) node.style.gridColumnStart = P.dow(d) + 1;
        grid.append(node); last = r || last;
      }
      return el('div', { className: 'month' }, el('h3', {}, show(m + '-01', { day: undefined, month: 'long', year: m.endsWith('-01') || m === months[0] ? 'numeric' : undefined }), el('span', { className: last.balance < 0 ? 'bad' : '' }, left(last.balance))), grid);
    }));
  }

  const fields = () => [...$('settings').elements].filter(f => f.name);
  function fillSettings() { for (const f of fields()) if (f.type === 'checkbox') f.checked = plan.settings[f.name]; else f.value = plan.settings[f.name] ?? ''; }
  $('settings').addEventListener('submit', e => e.preventDefault());
  $('settings').addEventListener('change', e => {
    const f = e.target, s = { ...plan.settings };
    if (!f.name) return;
    if (f.type === 'checkbox') s[f.name] = f.checked;
    else if (f.type === 'number') s[f.name] = f.value === '' ? (['cap', 'carryover'].includes(f.name) ? null : NaN) : +f.value;
    else s[f.name] = f.value;
    try { plan = P.readPlan({ ...plan, settings: s }); }
    catch (err) { say(`That needs a ${f.type === 'date' ? 'date' : 'number'}, so your last one is still in use.`); fillSettings(); return; }
    update();
  });
  function drawHolidays() {
    const swap = (h, next) => { plan = { ...plan, holidays: plan.holidays.flatMap(x => x !== h ? [x] : next ? [next] : []) }; update(); };
    redraw($('holidays'), ...plan.holidays.filter(h => h.date >= plan.settings.asOf).map(h => el('li', {},
      el('span', {}, h.name, el('small', {}, long(h.date))),
      el('select', { ariaLabel: `${h.name}, ${long(h.date)}`, 'data-key': h.date, onchange: e => swap(h, { ...h, kind: e.target.value }) },
        el('option', { value: 'off', selected: h.kind === 'off' }, 'Day off'), el('option', { value: 'earn', selected: h.kind === 'earn' }, 'Earns flex')),
      el('button', { type: 'button', ariaLabel: `Remove ${h.name}, ${long(h.date)}`, onclick: () => swap(h, null) }, '×'))));
  }
  $('holAdd').onclick = () => {
    const date = $('holDate').value, name = $('holName').value.trim();
    if (!P.isDate(date) || !name) return say('A holiday needs a name and a date.');
    if (plan.holidays.some(h => h.date === date)) return say(`${long(date)} is already on your list.`);
    plan = { ...plan, holidays: [...plan.holidays, { date, name, kind: 'off' }].sort((a, b) => a.date < b.date ? -1 : 1) };
    $('holDate').value = $('holName').value = ''; update();
  };

  $('add').onclick = () => {
    const from = plan.settings.asOf > today ? plan.settings.asOf : today, start = P.addDays(from, 28 + (8 - P.dow(from)) % 7), id = `trip-${Date.now()}`;
    plan = { ...plan, trips: [...plan.trips, { id, name: 'New trip', start, end: P.addDays(start, 4), use: 'pto' }] };
    buildTrips(); update(); const n = $('name-' + id); n.focus(); n.select();
  };
  function swap(next, sample) { plan = next; isSample = sample; allMonths = false; fillSettings(); buildTrips(); update(); }
  const sure = () => isSample || confirm('This replaces the plan on this page. Save a copy first if you want to keep it.');
  $('own').onclick = () => { swap(P.blankPlan(today), false); const b = $('settings').elements.balance; b.focus(); b.select(); };
  $('ownTop').onclick = $('own').onclick;
  $('sample').onclick = () => { if (sure()) { swap(P.samplePlan(today), true); scrollTo(0, 0); } };
  $('more').onclick = () => { allMonths = true; drawYear(); };
  $('save').onclick = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(plan, null, 2)], { type: 'application/json' }));
    el('a', { href: url, download: 'pto-plan.json' }).click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  $('open').onclick = () => $('file').click();
  $('file').onchange = async e => {
    const f = e.target.files[0]; e.target.value = '';
    if (!f) return;
    try { const next = P.readPlan(JSON.parse(await f.text())); if (sure()) { swap(next, false); say(`Opened ${f.name}.`); } }
    catch (err) { say("That file isn't a PTO plan. Choose one you saved from this page."); }
  };

  function update() {
    result = P.project(plan);
    drawAnswer(); drawPool(); drawTrips(); drawYear(); drawHolidays();
    $('own').hidden = $('sampleNote').hidden = !isSample; $('sample').hidden = isSample;
    store();
  }
  $('key').append(...['pto', 'flex', 'remote', 'off'].map(k => el('span', { className: k }, icon(k), NAMES[k])));
  let width = 0;
  new ResizeObserver(() => { if ($('pool').clientWidth !== width) { width = $('pool').clientWidth; drawPool(); } }).observe($('pool'));
  load(); fillSettings(); buildTrips(); update();
})();
