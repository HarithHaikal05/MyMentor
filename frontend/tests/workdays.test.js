import assert from 'node:assert/strict';
import test from 'node:test';
import { availableToStudents, meetsNotice } from '../src/portal/workdays.js';

const slot = { date: '2027-01-04', start_time: '09:00:00', end_time: '09:30:00' };
const cutoff = Date.parse('2027-01-03T23:00:00Z'); // 07:00 in Malaysia

test('published slots and proposed times allow exactly two hours of notice', () => {
  for (const check of [availableToStudents, meetsNotice]) {
    assert.equal(check(slot, cutoff), true);
    assert.equal(check(slot, cutoff + 1), false);
  }
});

test('the notice period does not expose private or booked slots', () => {
  assert.equal(availableToStudents({ ...slot, private: true }, cutoff), false);
  assert.equal(availableToStudents({ ...slot, is_booked: true }, cutoff), false);
});
