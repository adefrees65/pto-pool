const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../planner.js');

// 2027-03-01 is a Monday.
const plan = (over = {}, settings = {}) => ({
  settings: { asOf: '2027-03-01', balance: 40, accrual: 4, every: '14', payday: '2027-03-05', hoursPerDay: 8, flex: 0, flexExpires: true, carryover: null, cap: null, ...settings },
  trips: [], holidays: [], days: {}, ...over,
});
const trip = (start, end, use = 'pto', name = 'Trip') => ({ id: name, name, start, end, use });
const on = (p, date) => P.project(p).days.find(d => d.date === date);

test('adds hours every two weeks from the next payday', () => {
  assert.equal(on(plan(), '2027-03-04').balance, 40);
  assert.equal(on(plan(), '2027-03-05').balance, 44);
  assert.equal(on(plan(), '2027-03-18').balance, 44);
  assert.equal(on(plan(), '2027-03-19').balance, 48);
});
test('twice a month pays on the 15th and the last day', () => {
  const p = plan({}, { every: 'semimonthly', payday: '2027-03-15' });
  assert.equal(on(p, '2027-03-15').balance, 44);
  assert.equal(on(p, '2027-03-31').balance, 48);
  assert.equal(on(p, '2027-04-30').balance, 56);
});
test('monthly payday on the 31st uses the last day of short months', () => {
  const p = plan({}, { every: 'monthly', payday: '2027-03-31' });
  assert.equal(on(p, '2027-04-29').balance, 44);
  assert.equal(on(p, '2027-04-30').balance, 48);
  assert.equal(on(p, '2027-05-30').balance, 48);
  assert.equal(on(p, '2027-05-31').balance, 52);
});
test('a PTO trip charges weekdays only', () => {
  const r = P.project(plan({ trips: [trip('2027-03-05', '2027-03-09')] }));
  assert.equal(r.trips[0].ptoHours, 24);
  assert.equal(r.trips[0].after, 20);
});
test('a remote trip charges nothing', () => {
  assert.equal(P.project(plan({ trips: [trip('2027-03-08', '2027-03-12', 'remote')] })).trips[0].ptoHours, 0);
});
test('a holiday inside a trip is not charged', () => {
  const p = plan({ trips: [trip('2027-03-08', '2027-03-09')], holidays: [{ date: '2027-03-08', name: 'Day off', kind: 'off' }] });
  assert.equal(P.project(p).trips[0].ptoHours, 8);
});
test('a day marked by hand beats the trip', () => {
  const p = plan({ trips: [trip('2027-03-08', '2027-03-09')], days: { '2027-03-08': 'remote' } });
  assert.equal(P.project(p).trips[0].ptoHours, 8);
});
test('overlapping trips charge a day once, as PTO', () => {
  const p = plan({ trips: [trip('2027-03-08', '2027-03-08', 'remote', 'A'), trip('2027-03-08', '2027-03-08', 'pto', 'B')] });
  assert.equal(on(p, '2027-03-08').balance, 36);
});
test('a flex day uses the flex bank, not PTO', () => {
  const d = on(plan({ days: { '2027-03-02': 'flex' } }, { flex: 1 }), '2027-03-02');
  assert.deepEqual([d.balance, d.flex, d.flexShort], [40, 0, false]);
});
test('a flex day with an empty bank is charged as PTO', () => {
  const d = on(plan({ days: { '2027-03-02': 'flex' } }), '2027-03-02');
  assert.deepEqual([d.balance, d.flex, d.flexShort], [32, 0, true]);
});
test('working an optional holiday earns a flex day', () => {
  const p = plan({ holidays: [{ date: '2027-03-02', name: 'Optional', kind: 'earn' }] });
  assert.equal(on(p, '2027-03-02').flex, 1);
});
test('taking an optional holiday off earns nothing', () => {
  const p = plan({ holidays: [{ date: '2027-03-02', name: 'Optional', kind: 'earn' }], trips: [trip('2027-03-02', '2027-03-02')] });
  assert.deepEqual([on(p, '2027-03-02').flex, on(p, '2027-03-02').balance], [0, 32]);
});
test('unused flex days expire at new year only when the setting is on', () => {
  assert.equal(on(plan({}, { flex: 2 }), '2028-01-01').flex, 0);
  assert.equal(on(plan({}, { flex: 2, flexExpires: false }), '2028-01-01').flex, 2);
});
test('carryover trims the balance on January 1', () => {
  const p = plan({}, { accrual: 0, carryover: 16 });
  assert.equal(on(p, '2027-12-31').balance, 40);
  assert.equal(on(p, '2028-01-01').balance, 16);
});
test('a cap stops new hours without removing existing ones', () => {
  assert.equal(on(plan({}, { cap: 42 }), '2027-03-05').balance, 42);
  assert.equal(on(plan({}, { cap: 30 }), '2027-03-05').balance, 40);
});
test('a trip that dips below zero reports how short it is', () => {
  const r = P.project(plan({ trips: [trip('2027-03-08', '2027-03-15')] }));
  assert.equal(r.trips[0].short, 4);
  assert.equal(r.short.date, '2027-03-15');
});
test('starting below zero is not a shortage until time off is taken', () => {
  const r = P.project(plan({}, { balance: -10 }));
  assert.equal(r.short, null);
  assert.equal(r.backAbove, '2027-04-02');
});
test('an earlier remote day does not get blamed for a negative balance', () => {
  const r = P.project(plan({ trips: [trip('2027-03-02', '2027-03-03', 'remote')] }, { balance: -10 }));
  assert.equal(r.trips[0].short, 0);
});
test('small decimals do not drift into a false shortage', () => {
  const r = P.project(plan({ trips: [trip('2027-03-08', '2027-03-08')] }, { balance: 7.7, accrual: 0.1, payday: '2027-03-02', every: '7', hoursPerDay: 7.8 }));
  assert.equal(r.trips[0].short, 0);
  assert.equal(r.trips[0].after, 0);
});
test('US holidays move to the nearest weekday', () => {
  const h = P.usHolidays(2027);
  assert.equal(h.find(x => x.name === 'Independence Day').date, '2027-07-05');
  assert.equal(h.find(x => x.name === 'Christmas Day').date, '2027-12-24');
  assert.equal(h.find(x => x.name === 'Thanksgiving').date, '2027-11-25');
  assert.equal(h.find(x => x.name === 'Memorial Day').date, '2027-05-31');
  assert.equal(h.find(x => x.name === 'Labor Day').date, '2027-09-06');
});
test('a Saturday New Year is observed in the year before', () => {
  assert.ok(P.blankPlan('2027-03-01').holidays.some(h => h.date === '2027-12-31'));
});
test('the plan runs through the end of next year', () => {
  assert.equal(P.project(plan()).end, '2028-12-31');
});
test('trip dates are checked', () => {
  assert.match(P.checkTrip(trip('2027-03-09', '2027-03-08'), plan()), /before it starts/);
  assert.match(P.checkTrip(trip('', '2027-03-08'), plan()), /both dates/);
  assert.match(P.checkTrip(trip('2027-02-01', '2027-02-08'), plan()), /between/);
  assert.match(P.checkTrip(trip('2027-02-31', '2027-03-08'), plan()), /both dates/);
  assert.equal(P.checkTrip(trip('2027-03-08', '2027-03-08'), plan()), '');
});
test('a saved plan reads back the same', () => {
  const p = P.samplePlan('2027-03-01');
  assert.deepEqual(P.readPlan(JSON.parse(JSON.stringify(p))), p);
});
test('a file that is not a plan is refused', () => {
  for (const bad of [null, [], {}, { settings: { asOf: 'x' } }, { ...plan(), settings: { ...plan().settings, balance: 'lots' } }, { ...plan(), settings: { ...plan().settings, every: '0' } }])
    assert.throws(() => P.readPlan(bad), /plan/);
});
test('unknown day marks and broken trips in a file are dropped', () => {
  const p = P.readPlan({ ...plan(), days: { '2027-03-02': 'evil', nope: 'pto', '2027-03-03': 'pto' }, trips: [{ name: 5 }, trip('2027-03-08', '2027-03-08')] });
  assert.deepEqual(p.days, { '2027-03-03': 'pto' });
  assert.equal(p.trips.length, 1);
});
test('a trip that is switched off costs nothing but still says whether it would fit', () => {
  const r = P.project(plan({ trips: [{ ...trip('2027-03-08', '2027-03-15'), skip: true }] }));
  assert.equal(r.days.find(d => d.date === '2027-03-15').balance, 44);
  assert.equal(r.short, null);
  assert.equal(r.trips[0].short, 4);
});
test('switching a day inside a trip from PTO to flex changes what the trip costs', () => {
  const r = P.project(plan({ trips: [trip('2027-03-08', '2027-03-09')], days: { '2027-03-09': 'flex' } }, { flex: 1 }));
  assert.deepEqual([r.trips[0].ptoHours, r.trips[0].flexDays], [8, 1]);
});
test('a trip that leaves a later trip short names the later trip', () => {
  const r = P.project(plan({ trips: [trip('2027-03-08', '2027-03-11', 'pto', 'A'), trip('2027-03-22', '2027-03-24', 'pto', 'B')] }));
  assert.equal(r.trips[0].short, 0);
  assert.equal(r.trips[1].short, 8);
});
test('moving a trip takes the length with it and drops day marks left behind', () => {
  const p = P.changeTrip(plan({ trips: [trip('2027-03-08', '2027-03-10')], days: { '2027-03-09': 'flex', '2027-04-01': 'pto' } }), 'Trip', { start: '2027-03-15' });
  assert.deepEqual([p.trips[0].start, p.trips[0].end], ['2027-03-15', '2027-03-17']);
  assert.deepEqual(p.days, { '2027-04-01': 'pto' });
});
test('a half-typed date does not drop day marks', () => {
  const p = P.changeTrip(plan({ trips: [trip('2027-03-08', '2027-03-10')], days: { '2027-03-09': 'flex' } }), 'Trip', { start: '' });
  assert.deepEqual(p.days, { '2027-03-09': 'flex' });
});
test('removing a trip drops its marks but keeps those another trip needs', () => {
  const p = P.changeTrip(plan({ trips: [trip('2027-03-08', '2027-03-10', 'pto', 'A'), trip('2027-03-10', '2027-03-11', 'pto', 'B')], days: { '2027-03-09': 'flex', '2027-03-10': 'flex' } }), 'A', null);
  assert.deepEqual(p.trips.map(t => t.id), ['B']);
  assert.deepEqual(p.days, { '2027-03-10': 'flex' });
});
test('a maybe trip that would leave a later trip short says so', () => {
  const r = P.project(plan({ trips: [{ ...trip('2027-03-08', '2027-03-11', 'pto', 'Maybe'), skip: true }, trip('2027-03-22', '2027-03-24', 'pto', 'Later')] }));
  assert.equal(r.short, null);
  assert.equal(r.trips[0].short, 0);
  assert.equal(r.trips[0].wouldShort.hours, 8);
});
test('a trip already under way still counts, and a finished one is flagged', () => {
  assert.equal(P.checkTrip(trip('2027-02-25', '2027-03-03'), plan()), '');
  assert.match(P.checkTrip(trip('2027-02-01', '2027-02-03'), plan()), /between/);
});
test('a finished trip stays in a saved plan', () => {
  assert.equal(P.readPlan(plan({ trips: [trip('2027-02-01', '2027-02-03')] })).trips.length, 1);
});
test('a finished or half-typed trip is not counted', () => {
  const r = P.project(plan({ trips: [trip('', '2027-03-08'), trip('2027-03-09', '', 'pto', 'B')] }));
  assert.equal(r.days.reduce((n, d) => n + d.hours, 0), 0);
});
test('tapping a trip day goes PTO, flex, remote, holiday, then back to PTO', () => {
  let p = plan({ trips: [trip('2027-03-08', '2027-03-09')] }); const seen = [];
  for (let i = 0; i < 4; i++) { p = P.tapDay(p, '2027-03-08'); seen.push(P.dayType(p, '2027-03-08')); }
  assert.deepEqual(seen, ['flex', 'remote', 'off', 'pto']);
  assert.deepEqual(p.days, {});
});
test('tapping an ordinary day goes PTO, flex, work and earn flex, holiday, then back', () => {
  let p = plan(); const seen = [];
  for (let i = 0; i < 5; i++) { p = P.tapDay(p, '2027-03-08'); seen.push(P.dayType(p, '2027-03-08')); }
  assert.deepEqual(seen, ['pto', 'flex', 'earn', 'off', 'work']);
});
test('tapping a weekend logs a flex day earned, and again clears it', () => {
  const once = P.tapDay(plan(), '2027-03-06');
  assert.equal(P.dayType(once, '2027-03-06'), 'earn');
  assert.deepEqual(P.tapDay(once, '2027-03-06').days, {});
});
test('days of a maybe trip can be tapped before it counts', () => {
  const p = P.tapDay(plan({ trips: [{ ...trip('2027-03-08', '2027-03-09'), skip: true }] }), '2027-03-08');
  assert.equal(P.project(p).trips[0].days[0].type, 'flex');
});
test('setting every day of a trip clears its marks and leaves others', () => {
  const p = P.fillTrip(plan({ trips: [trip('2027-03-08', '2027-03-10')], days: { '2027-03-09': 'flex', '2027-04-01': 'pto' } }), 'Trip', 'remote');
  assert.equal(p.trips[0].use, 'remote');
  assert.deepEqual(p.days, { '2027-04-01': 'pto' });
});
