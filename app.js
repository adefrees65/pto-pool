/* Draws the page. The PTO rules live in planner.js. */
(function () {
  const P = Planner, KEY = 'pto-planner-v1', $ = id => document.getElementById(id);
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const NAMES = { pto: 'PTO', flex: 'Flex', remote: 'Remote', off: 'Holiday', earn: 'Work, earn flex', work: 'Workday', weekend: 'Weekend' };
  const SHORT = { pto: 'PTO', flex: 'Flex', remote: 'WFH', off: 'Hol', earn: '+Flex' };
  const show = (d, opts) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', ...opts });
  const long = d => show(d, { year: 'numeric' });
  const hrs = n => `${+n.toFixed(1)} ${Math.abs(+n.toFixed(1)) === 1 ? 'hour' : 'hours'}`;
  const left = n => n < 0 ? `${hrs(-n)} below zero` : `${hrs(n)} left`;
  const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

  function el(tag, props, ...kids) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (k in node && k !== 'list') node[k] = v; else node.setAttribute(k, v);
    }
    node.append(...kids.filter(k => k !== null && k !== undefined));
    return node;
  }
  const options = (list, value) => list.map(v => el('option', { value: v, selected: v === value }, NAMES[v]));

  let plan, isSample, year = null, brush = 'pto', result;

  function load() {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY));
      if (saved && !(saved.sample && saved.plan.settings.asOf !== today)) { plan = P.readPlan(saved.plan); isSample = !!saved.sample; return; }
    } catch (e) { /* unreadable or blocked storage: show the sample */ }
    plan = P.samplePlan(today); isSample = true;
  }
  function store() {
    try { localStorage.setItem(KEY, JSON.stringify({ plan, sample: isSample })); }
    catch (e) { $('status').textContent = "This browser won't keep your plan. Use Save a copy before you close the page."; }
  }

  /* Redraws one area and puts the keyboard focus back where it was. */
  function redraw(box, ...kids) {
    const key = box.contains(document.activeElement) && document.activeElement.dataset.key;
    box.replaceChildren(...kids.filter(Boolean));
    if (key) { const again = box.querySelector(`[data-key="${CSS.escape(key)}"]`); if (again) again.focus({ preventScroll: true }); }
  }

  function setMark(d, type) {
    const days = { ...plan.days };
    delete days[d];
    const usual = P.dayType({ ...plan, trips: plan.trips.map(t => ({ ...t, skip: false })), days }, d);
    if (type && type !== usual) days[d] = type;
    plan = { ...plan, days };
  }

  function drawAnswer() {
    const live = plan.trips.filter(t => !t.skip && !P.checkTrip(t, plan));
    const last = result.days[result.days.length - 1];
    if (result.short) {
      const d = result.short.date, t = live.find(x => d >= x.start && d <= x.end);
      $('headline').textContent = t ? `${t.name || 'Your trip'} is ${hrs(result.short.hours)} short` : `You're ${hrs(result.short.hours)} short on ${long(d)}`;
      const n = Math.ceil(result.short.hours / plan.settings.hoursPerDay);
      $('detail').textContent = `Change ${count(n, 'PTO day')} to flex or remote on or before ${long(d)}, or move the trip later.`;
    } else {
      $('headline').textContent = live.length ? 'Your trips fit' : 'Add a trip to see if it fits';
      const y = result.days.filter(x => x.date.endsWith('-12-31')).map(x => `${left(x.balance)} at the end of ${x.date.slice(0, 4)}`);
      const back = plan.settings.balance < 0 ? (result.backAbove ? `You're back above zero on ${long(result.backAbove)}. ` : `You stay below zero through ${long(last.date)}. `) : '';
      $('detail').textContent = `${back}${y.join(', ').replace(/^./, c => c.toUpperCase())}.`;
    }
    $('sampleNote').hidden = !isSample;
  }

  const outs = new Map();
  function buildTrips() {
    outs.clear();
    $('trips').replaceChildren(...plan.trips.map(t => {
      const out = el('div');
      outs.set(t.id, out);
      const start = el('input', { type: 'date', value: t.start }), end = el('input', { type: 'date', value: t.end });
      const edit = change => { plan = P.changeTrip(plan, t.id, change); update(); };
      start.addEventListener('change', () => { edit({ start: start.value }); end.value = plan.trips.find(x => x.id === t.id).end; });
      end.addEventListener('change', () => edit({ end: end.value }));
      return el('article', { className: 'trip' },
        el('div', { className: 'fields' },
          el('label', { className: 'wide' }, 'Trip', el('input', { value: t.name, maxLength: 80, id: 'name-' + t.id, oninput: e => edit({ name: e.target.value }) })),
          el('label', {}, 'First day', start), el('label', {}, 'Last day', end),
          el('label', { className: 'wide' }, 'Weekdays start as', el('select', { onchange: e => edit({ use: e.target.value }) }, ...options(['pto', 'remote'], t.use)))),
        out,
        el('div', { className: 'tools' },
          el('label', { className: 'check' }, el('input', { type: 'checkbox', checked: !t.skip, onchange: e => edit({ skip: !e.target.checked }) }), 'Count this trip in my plan'),
          el('button', { type: 'button', className: 'link', ariaLabel: `Remove ${t.name || 'trip'}`, onclick: () => { plan = P.changeTrip(plan, t.id, null); buildTrips(); update(); $('add').focus(); } }, 'Remove')));
    }));
    if (!plan.trips.length) $('trips').append(el('p', { className: 'quiet trip' }, 'No trips yet.'));
  }

  function drawTrips() {
    plan.trips.forEach((t, i) => {
      const out = outs.get(t.id), r = result.trips[i], error = P.checkTrip(t, plan);
      if (error) {
        const over = P.isDate(t.end) && t.end >= t.start && t.end < plan.settings.asOf;
        return redraw(out, el('p', { className: 'verdict' }, over ? "This trip is over, so it isn't counted." : error.replace(/\d{4}-\d\d-\d\d/g, long)));
      }
      const hurtsLater = t.skip && !r.short && r.wouldShort && (!result.short || r.wouldShort.hours > result.short.hours);
      const tag = r.short ? `${hrs(r.short)} short` : hurtsLater ? 'Leaves another trip short' : t.skip ? 'Would fit' : 'Fits';
      const used = [r.ptoHours ? `${hrs(r.ptoHours)} of PTO` : 'No PTO', r.flexDays ? count(r.flexDays, 'flex day') : null].filter(Boolean).join(' and ');
      redraw(out,
        el('div', { className: 'verdict' },
          el('span', { className: 'tag' + (r.short || hurtsLater ? ' bad' : t.skip ? ' maybe' : '') }, tag),
          el('span', {}, `${used}. ${left(r.after)} after.`)),
        r.flexShort ? el('p', { className: 'quiet' }, `${count(r.flexShort, 'flex day')} here ${r.flexShort === 1 ? "isn't" : "aren't"} in your bank by then, so ${r.flexShort === 1 ? 'it counts' : 'they count'} as PTO.`) : null,
        el('div', { className: 'dayset' }, ...r.days.filter(d => d.type !== 'weekend' && !P.isWeekend(d.date)).map(d =>
          el('label', { className: d.flexShort ? 'pto' : d.type }, show(d.date, { weekday: 'short' }),
            el('select', { 'data-key': d.date, onchange: e => { setMark(d.date, e.target.value); update(); } }, ...options(['pto', 'flex', 'remote', 'off', 'earn'], d.type))))));
    });
  }

  function svg(tag, attrs, text) {
    const n = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    if (text !== undefined) n.textContent = text;
    return n;
  }
  function drawChart() {
    const box = $('chart'), W = Math.max(280, box.clientWidth), H = 270, L = 40, R = 8, T = 28, B = 26;
    const days = result.days, vals = days.map(d => d.balance);
    let lo = Math.min(0, ...vals), hi = Math.max(8, ...vals);
    const step = [8, 20, 40, 80, 100, 200, 400, 1000, 5000].find(s => (hi - lo) / s <= 5) || (hi - lo) / 4;
    lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step;
    const x = i => L + i / Math.max(1, days.length - 1) * (W - L - R), y = v => T + (hi - v) / (hi - lo) * (H - T - B);
    const at = d => Math.max(0, Math.min(days.length - 1, Math.round((Date.parse(d) - Date.parse(days[0].date)) / 864e5)));
    const last = days[days.length - 1];
    const s = svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', tabindex: 0, 'aria-label': `PTO balance from ${long(days[0].date)} to ${long(last.date)}. Lowest ${hrs(Math.min(...vals))}, ending at ${hrs(last.balance)}. Use the arrow keys to read it week by week.` });
    let labelEnd = -1;
    plan.trips.filter(t => !t.skip && !P.checkTrip(t, plan)).sort((a, b) => a.start < b.start ? -1 : 1).forEach(t => {
      const a = x(at(t.start)), w = Math.max(3, x(at(t.end)) - a);
      s.append(svg('rect', { class: 'band', x: a, y: T, width: w, height: H - T - B }));
      const name = t.name.length > 22 ? t.name.slice(0, 21) + '…' : t.name, size = name.length * 7;
      const lx = Math.max(L, Math.min(a, W - R - size));
      if (W > 520 && lx > labelEnd) { s.append(svg('text', { x: lx, y: 16 }, name)); labelEnd = lx + size + 8; }
    });
    for (let v = lo; v <= hi + 1e-6; v += step) {
      s.append(svg('line', { class: v === 0 ? 'zero' : 'grid', x1: L, x2: W - R, y1: y(v), y2: y(v) }), svg('text', { x: L - 8, y: y(v) + 4, 'text-anchor': 'end' }, Math.round(v)));
    }
    const every = Math.ceil(days.length / 30 / Math.max(2, Math.floor((W - L) / 62)));
    let m = 0;
    days.forEach((d, i) => { if (d.date.endsWith('-01') && m++ % every === 0 && x(i) < W - 28) s.append(svg('text', { x: x(i), y: H - 6 }, show(d.date, { day: undefined }) + (d.date.slice(5, 7) === '01' ? ` ${d.date.slice(0, 4)}` : ''))); });
    const line = f => days.map((d, i) => i ? `H${x(i).toFixed(1)}V${y(f(d.balance)).toFixed(1)}` : `M${x(0)} ${y(f(d.balance)).toFixed(1)}`).join('');
    if (lo < 0) s.append(svg('path', { class: 'under', d: `${line(v => Math.min(0, v))}V${y(0)}H${x(0)}Z` }));
    s.append(svg('path', { class: 'bal', d: line(v => v) }));
    const cross = svg('line', { class: 'cross', y1: T, y2: H - B, visibility: 'hidden' }), tip = el('div', { className: 'tip', hidden: true });
    s.append(cross);
    let pos = 0;
    const point = i => {
      pos = Math.max(0, Math.min(days.length - 1, i));
      const d = days[pos];
      cross.setAttribute('x1', x(pos)); cross.setAttribute('x2', x(pos)); cross.setAttribute('visibility', 'visible');
      tip.replaceChildren(el('b', {}, hrs(d.balance)), long(d.date) + (d.type in SHORT ? `, ${NAMES[d.type]}` : ''));
      tip.hidden = false;
      tip.style.left = Math.max(0, Math.min(W - tip.offsetWidth, x(pos) + 10)) + 'px';
    };
    const hide = () => { tip.hidden = true; cross.setAttribute('visibility', 'hidden'); };
    s.addEventListener('pointermove', e => { const r = s.getBoundingClientRect(); point(Math.round(((e.clientX - r.left) / r.width * W - L) / (W - L - R) * (days.length - 1))); });
    s.addEventListener('pointerleave', hide); s.addEventListener('blur', hide);
    s.addEventListener('focus', () => { if (s.matches(':focus-visible')) point(pos); });
    s.addEventListener('keydown', e => { const by = { ArrowRight: 7, ArrowLeft: -7 }[e.key]; if (by) { e.preventDefault(); point(pos + by); } });
    box.replaceChildren(s, tip);
  }

  function drawCalendar() {
    const years = [...new Set(result.days.map(d => d.date.slice(0, 4)))];
    if (!years.includes(year)) {
      const first = plan.trips.find(t => !P.checkTrip(t, plan) && t.start >= plan.settings.asOf);
      year = first ? first.start.slice(0, 4) : years[0];
    }
    redraw($('years'), ...years.map(y => el('button', { type: 'button', 'data-key': y, ariaPressed: String(y === year), onclick: () => { year = y; drawCalendar(); } }, y)));
    const map = new Map(result.days.map(d => [d.date, d])), months = [];
    for (let m = 1; m <= 12; m++) {
      const first = `${year}-${String(m).padStart(2, '0')}-01`, cells = [];
      for (let d = first; d.slice(5, 7) === first.slice(5, 7); d = P.addDays(d, 1)) cells.push(d);
      const last = map.get(cells[cells.length - 1]);
      if (!last) continue;
      const grid = el('div', { className: 'grid7' }, ...['S', 'M', 'T', 'W', 'T', 'F', 'S'].map(x => el('span', { ariaHidden: 'true' }, x)));
      cells.forEach((d, i) => {
        const r = map.get(d);
        const b = el('button', { type: 'button', 'data-key': d, className: `day ${r ? (r.flexShort ? 'pto' : r.type) : 'past'}${r && r.under ? ' under' : ''}`, disabled: !r }, String(i + 1));
        if (r) {
          const holiday = plan.holidays.find(h => h.date === d);
          b.ariaLabel = `${long(d)}, ${r.flexShort ? 'flex, counted as PTO' : NAMES[r.type]}${holiday ? `, ${holiday.name}` : ''}, ${left(r.balance)}`;
          b.title = holiday ? holiday.name : '';
          if (SHORT[r.type]) b.append(el('small', {}, r.flexShort ? 'PTO' : SHORT[r.type]));
          b.onclick = () => mark(d, r.type);
        }
        if (!i) b.style.gridColumnStart = P.dow(d) + 1;
        grid.append(b);
      });
      months.push(el('div', { className: 'month' }, el('h3', {}, show(first, { day: undefined, month: 'long' }), el('span', { className: last.balance < 0 ? 'low' : '' }, left(last.balance))), grid));
    }
    redraw($('calendar'), ...months);
  }

  function mark(d, current) {
    const maybe = plan.trips.find(t => t.skip && d >= t.start && d <= t.end), counted = plan.trips.some(t => !t.skip && d >= t.start && d <= t.end);
    if (P.isWeekend(d) && brush !== 'earn' && current !== 'earn') { say("Weekends don't use PTO. To log a weekend you worked, choose Work, earn flex."); return; }
    if (maybe && !counted) { say(`${long(d)} is part of ${maybe.name || 'a trip'}, which isn't counted yet. Count the trip first.`); return; }
    setMark(d, current === brush ? null : brush);
    say(''); update();
  }
  const say = text => { $('status').textContent = text; if (text && $('status').getBoundingClientRect().bottom < 0) toast(text); };
  let timer;
  function toast(text) {
    let t = $('toast'); if (!t) { t = el('div', { id: 'toast', className: 'tip', ariaHidden: 'true' }); document.body.append(t); }
    Object.assign(t.style, { position: 'fixed', top: 'auto', bottom: '20px', left: '16px', maxWidth: 'calc(100vw - 32px)', whiteSpace: 'normal' });
    t.textContent = text; t.hidden = false; clearTimeout(timer); timer = setTimeout(() => { t.hidden = true; }, 5000);
  }

  function fillSettings() {
    for (const f of $('settings').elements) if (f.name) { if (f.type === 'checkbox') f.checked = plan.settings[f.name]; else f.value = plan.settings[f.name] ?? ''; }
  }
  $('settings').addEventListener('change', e => {
    const f = e.target, s = { ...plan.settings };
    if (f.type === 'checkbox') s[f.name] = f.checked;
    else if (f.type === 'number') s[f.name] = f.value === '' ? (['cap', 'carryover'].includes(f.name) ? null : NaN) : +f.value;
    else s[f.name] = f.value;
    try { plan = P.readPlan({ ...plan, settings: s }); say(''); }
    catch (err) { say(`${f.labels[0].firstChild.textContent.trim()} needs a valid ${f.type === 'date' ? 'date' : 'number'}, so your last one is still in use.`); fillSettings(); return; }
    update();
  });
  $('settings').addEventListener('submit', e => e.preventDefault());

  function drawHolidays() {
    redraw($('holidays'), ...plan.holidays.filter(h => h.date >= plan.settings.asOf).map(h => el('li', {},
      el('span', {}, h.name, el('span', { className: 'when' }, long(h.date))),
      el('select', { ariaLabel: `${h.name}, ${long(h.date)}`, 'data-key': h.date + h.name, onchange: e => { const kind = e.target.value; plan = { ...plan, holidays: plan.holidays.map(x => x === h ? { ...h, kind } : x) }; update(); } },
        el('option', { value: 'off', selected: h.kind === 'off' }, 'Day off'), el('option', { value: 'earn', selected: h.kind === 'earn' }, 'Earns flex')),
      el('button', { type: 'button', className: 'link', ariaLabel: `Remove ${h.name}, ${long(h.date)}`, onclick: () => { plan = { ...plan, holidays: plan.holidays.filter(x => x !== h) }; update(); } }, 'Remove'))));
  }
  $('addHoliday').addEventListener('submit', e => {
    e.preventDefault();
    const f = e.target.elements, date = f.date.value, name = f.name.value.trim();
    if (!P.isDate(date) || !name) return;
    if (plan.holidays.some(h => h.date === date)) { say(`${long(date)} is already on your holiday list.`); return; }
    plan = { ...plan, holidays: [...plan.holidays, { date, name, kind: 'off' }].sort((a, b) => a.date < b.date ? -1 : 1) };
    e.target.reset(); say(''); update();
  });

  $('add').onclick = () => {
    const from = plan.settings.asOf > today ? plan.settings.asOf : today, start = P.addDays(from, 28 + (8 - P.dow(from)) % 7), id = `trip-${Date.now()}`;
    plan = { ...plan, trips: [...plan.trips, { id, name: 'New trip', start, end: P.addDays(start, 4), use: 'pto' }] };
    buildTrips(); update(); const n = $('name-' + id); n.focus(); n.select();
  };
  function swap(next, sample) { plan = next; isSample = sample; year = null; fillSettings(); buildTrips(); update(); }
  const sure = () => isSample || confirm('This replaces the plan on this page. Save a copy first if you want to keep it.');
  $('own').onclick = () => { if (sure()) { swap(P.blankPlan(today), false); $('settings').elements.balance.focus(); $('settings').elements.balance.select(); say('Start with Your PTO, then add a trip.'); } };
  $('sample').onclick = () => { if (sure()) { swap(P.samplePlan(today), true); say(''); } };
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

  function update() { result = P.project(plan); drawAnswer(); drawTrips(); drawChart(); drawCalendar(); drawHolidays(); store(); }
  let width = 0;
  new ResizeObserver(() => { if ($('chart').clientWidth !== width) { width = $('chart').clientWidth; drawChart(); } }).observe($('chart'));
  $('brush').append(...['pto', 'flex', 'remote', 'off', 'earn'].map(v => el('label', { className: v }, el('input', { type: 'radio', name: 'brush', value: v, checked: v === brush, onchange: () => { brush = v; } }), NAMES[v])));
  load(); fillSettings(); buildTrips(); update();
})();
