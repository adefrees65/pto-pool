/* The PTO rules, kept apart from the page so they can be tested. Dates are 'YYYY-MM-DD' text, counted in UTC so time zones can't shift a day. */
(function (root) {
  const DAY = 86400000;
  const TYPES = ['pto', 'flex', 'remote', 'off', 'earn', 'work'];
  const EVERY = ['7', '14', 'semimonthly', 'monthly'];
  const ms = iso => Date.parse(iso + 'T00:00:00Z');
  const iso = t => new Date(t).toISOString().slice(0, 10);
  const isDate = s => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) && !isNaN(ms(s)) && iso(ms(s)) === s;
  const addDays = (d, n) => iso(ms(d) + n * DAY);
  const dow = d => new Date(ms(d)).getUTCDay();
  const isWeekend = d => dow(d) % 6 === 0;
  const lastOfMonth = d => +iso(Date.UTC(+d.slice(0, 4), +d.slice(5, 7), 0)).slice(8);
  const round = n => Math.round(n * 1000) / 1000 || 0;
  const planEnd = plan => `${+plan.settings.asOf.slice(0, 4) + 1}-12-31`;

  function nthWeekday(year, month, weekday, n) { // n = -1 means the last one
    const first = iso(Date.UTC(year, month - 1, 1));
    const day = 1 + (weekday - dow(first) + 7) % 7;
    const last = lastOfMonth(first);
    const pick = n > 0 ? day + (n - 1) * 7 : day + Math.floor((last - day) / 7) * 7;
    return addDays(first, pick - 1);
  }
  const observed = d => dow(d) === 6 ? addDays(d, -1) : dow(d) === 0 ? addDays(d, 1) : d;

  function usHolidays(year) {
    return [
      ["New Year's Day", observed(`${year}-01-01`)],
      ['Memorial Day', nthWeekday(year, 5, 1, -1)],
      ['Independence Day', observed(`${year}-07-04`)],
      ['Labor Day', nthWeekday(year, 9, 1, 1)],
      ['Thanksgiving', nthWeekday(year, 11, 4, 4)],
      ['Christmas Day', observed(`${year}-12-25`)],
    ].map(([name, date]) => ({ date, name, kind: 'off' }));
  }
  const byDate = (a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0;

  function blankPlan(today) {
    const year = +today.slice(0, 4), end = `${year + 1}-12-31`;
    const payday = addDays(today, (5 - dow(today) + 7) % 7 || 7);
    return {
      settings: { asOf: today, balance: 0, accrual: 4, every: '14', payday, hoursPerDay: 8, flex: 0, flexExpires: true, carryover: null, cap: null },
      trips: [], days: {},
      holidays: [year, year + 1, year + 2].flatMap(usHolidays).filter(h => h.date >= today && h.date <= end).sort(byDate),
    };
  }

  function samplePlan(today) {
    const plan = blankPlan(today);
    const monday = addDays(today, (8 - dow(today)) % 7);
    const at = (week, day) => addDays(monday, week * 7 + day);
    Object.assign(plan.settings, { balance: 24, accrual: 3.5, flex: 1, flexExpires: false });
    plan.trips = [
      { id: 'wedding', name: "College friend's wedding", start: at(7, 3), end: at(8, 0), use: 'pto' },
      { id: 'coast', name: 'Coast road trip', start: at(20, 0), end: at(21, 1), use: 'pto' },
      { id: 'cabin', name: 'Working from a cabin', start: at(32, 0), end: at(33, 4), use: 'remote' },
      { id: 'camping', name: 'Camping, maybe', start: at(43, 4), end: at(44, 0), use: 'pto', skip: true },
    ];
    return plan;
  }

  const validDates = t => isDate(t.start) && isDate(t.end) && t.end >= t.start;
  const inTrip = (t, d) => validDates(t) && d >= t.start && d <= t.end;

  /* What kind of day this is: a mark made by hand wins, then holidays, then trips. */
  function dayType(plan, d) {
    const mark = plan.days[d];
    if (isWeekend(d)) return mark === 'earn' ? 'earn' : 'weekend';
    const trips = plan.trips.filter(t => !t.skip && inTrip(t, d));
    // Marks made for a trip stop counting when that trip is switched off.
    const onlySkipped = !trips.length && plan.trips.some(t => t.skip && inTrip(t, d));
    if (mark && !onlySkipped) return mark;
    const holiday = plan.holidays.find(h => h.date === d);
    if (holiday && holiday.kind === 'off') return 'off';
    if (trips.some(t => t.use === 'pto')) return 'pto';
    if (holiday) return 'earn';
    return trips.length ? 'remote' : 'work';
  }

  function isPayday(s, d) {
    if (d < s.payday) return false;
    const day = +d.slice(8), last = lastOfMonth(d);
    if (s.every === 'semimonthly') return day === 15 || day === last;
    if (s.every === 'monthly') return day === Math.min(+s.payday.slice(8), last);
    return (ms(d) - ms(s.payday)) / DAY % +s.every === 0;
  }

  function run(plan) {
    const s = plan.settings, end = planEnd(plan), days = [];
    let balance = s.balance, flex = s.flex, short = null, backAbove = null;
    for (let d = s.asOf; d <= end; d = addDays(d, 1)) {
      if (d.endsWith('-01-01') && d !== s.asOf) {
        if (s.flexExpires) flex = 0;
        if (s.carryover !== null) balance = Math.min(balance, s.carryover);
      }
      if (isPayday(s, d)) balance = s.cap === null ? balance + s.accrual : Math.max(balance, Math.min(s.cap, balance + s.accrual));
      const type = dayType(plan, d);
      let flexShort = false, hours = 0;
      if (type === 'earn') flex++;
      if (type === 'flex') { if (flex >= 1) flex--; else flexShort = true; }
      if (type === 'pto' || flexShort) hours = s.hoursPerDay;
      balance = round(balance - hours);
      const under = hours && balance < 0 ? -balance : 0;
      if (under && (!short || under > short.hours)) short = { date: d, hours: under };
      if (s.balance < 0 && !backAbove && balance >= 0) backAbove = d;
      days.push({ date: d, type, balance, flex, hours, flexShort, under });
    }
    return { days, end, short, backAbove };
  }

  function summarize(trip, days) {
    const own = days.filter(d => inTrip(trip, d.date));
    return {
      id: trip.id,
      ptoHours: round(own.reduce((n, d) => n + d.hours, 0)),
      flexDays: own.filter(d => d.type === 'flex' && !d.flexShort).length,
      flexShort: own.filter(d => d.flexShort).length,
      short: Math.max(0, ...own.map(d => d.under)),
      after: own.length ? own[own.length - 1].balance : null,
      days: own,
    };
  }

  /* A trip that is switched off is worked out as if it were on, so you can see whether it would fit. */
  function project(plan) {
    const main = run(plan);
    main.trips = plan.trips.map(t => {
      if (!t.skip) return summarize(t, main.days);
      const trial = run({ ...plan, trips: plan.trips.map(x => x === t ? { ...t, skip: false } : x) });
      return { ...summarize(t, trial.days), wouldShort: trial.short };
    });
    return main;
  }

  function checkTrip(t, plan) {
    if (!isDate(t.start) || !isDate(t.end)) return 'Pick both dates.';
    if (t.end < t.start) return 'This trip ends before it starts.';
    if (t.end < plan.settings.asOf || t.end > planEnd(plan)) return `Pick dates between ${plan.settings.asOf} and ${planEnd(plan)}.`;
    return '';
  }

  /* Edits or removes (change = null) a trip. Day marks the trip no longer covers go with it, so they can't keep charging PTO. */
  function changeTrip(plan, id, change) {
    const old = plan.trips.find(t => t.id === id);
    const next = change && { ...old, ...change };
    if (next && change.start && !change.end && isDate(change.start) && validDates(old)) {
      next.end = addDays(change.start, (ms(old.end) - ms(old.start)) / DAY);
    }
    const trips = plan.trips.flatMap(t => t !== old ? [t] : next ? [next] : []);
    const days = { ...plan.days };
    if (!next || !checkTrip(next, plan)) {
      for (const d of Object.keys(days)) if (inTrip(old, d) && !trips.some(t => inTrip(t, d))) delete days[d];
    }
    return { ...plan, trips, days };
  }

  const TRIP_TAPS = ['pto', 'flex', 'remote', 'off'], DAY_TAPS = ['work', 'pto', 'flex', 'earn', 'off'], WEEKEND_TAPS = ['weekend', 'earn'];

  /* Moves a day to its next kind. A maybe trip is treated as counted, so its days can be planned too. */
  function tapDay(plan, d) {
    const full = { ...plan, trips: plan.trips.map(t => ({ ...t, skip: false })) };
    const taps = isWeekend(d) ? WEEKEND_TAPS : plan.trips.some(t => inTrip(t, d)) ? TRIP_TAPS : DAY_TAPS;
    const next = taps[(taps.indexOf(dayType(full, d)) + 1) % taps.length];
    const days = { ...plan.days };
    delete days[d];
    if (dayType({ ...full, days }, d) !== next) days[d] = next;
    return { ...plan, days };
  }

  /* Sets every weekday of a trip to one kind. */
  function fillTrip(plan, id, use) {
    const trip = plan.trips.find(t => t.id === id), days = { ...plan.days };
    for (const d of Object.keys(days)) if (inTrip(trip, d)) delete days[d];
    return { ...plan, days, trips: plan.trips.map(t => t === trip ? { ...t, use } : t) };
  }

  /* Reads a saved plan. Refuses anything that isn't one and drops parts it doesn't know. */
  function readPlan(raw) {
    const fail = () => { throw new Error("That file isn't a PTO plan."); };
    const s = raw && raw.settings;
    if (!s || !isDate(s.asOf) || !isDate(s.payday) || !EVERY.includes(s.every)) fail();
    const num = (v, min) => Number.isFinite(v) && v >= min ? v : fail();
    const opt = v => v === null || v === undefined ? null : num(v, 0);
    const plan = {
      settings: {
        asOf: s.asOf, balance: num(s.balance, -Infinity), accrual: num(s.accrual, 0), every: s.every, payday: s.payday,
        hoursPerDay: num(s.hoursPerDay, 0), flex: num(s.flex, 0), flexExpires: s.flexExpires !== false,
        carryover: opt(s.carryover), cap: opt(s.cap),
      },
      trips: [], days: {}, holidays: [],
    };
    const list = v => Array.isArray(v) ? v : [];
    list(raw.trips).forEach((t, i) => {
      if (!t || typeof t.name !== 'string' || !validDates(t)) return;
      const trip = { id: typeof t.id === 'string' ? t.id : `trip-${i}`, name: t.name, start: t.start, end: t.end, use: t.use === 'remote' ? 'remote' : 'pto' };
      if (t.skip) trip.skip = true;
      plan.trips.push(trip);
    });
    for (const [d, type] of Object.entries(raw.days || {})) if (isDate(d) && TYPES.includes(type)) plan.days[d] = type;
    for (const h of list(raw.holidays)) if (h && isDate(h.date) && typeof h.name === 'string') plan.holidays.push({ date: h.date, name: h.name, kind: h.kind === 'earn' ? 'earn' : 'off' });
    return plan;
  }

  const api = { addDays, dow, isDate, isWeekend, planEnd, usHolidays, blankPlan, samplePlan, dayType, project, checkTrip, changeTrip, tapDay, fillTrip, readPlan };
  if (typeof module !== 'undefined') module.exports = api; else root.Planner = api;
})(this);
