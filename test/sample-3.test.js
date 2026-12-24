const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../planner.js');

// Split in parts so they run side by side. Together they cover 1,500 opening days.
test('the sample is valid and shows one trip that runs short, whatever day it is opened', () => {
  for (let i = 1000; i < 1500; i++) {
    const today = P.addDays('2026-12-24', i), p = P.samplePlan(today);
    for (const t of p.trips) assert.equal(P.checkTrip(t, p), '', today);
    assert.equal(P.project(p).trips.filter(t => t.short).length, 1, today);
  }
});
