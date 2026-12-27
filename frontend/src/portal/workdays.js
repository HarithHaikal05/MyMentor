import { useState, useEffect } from 'react';

export function useScheduleTime() {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

export const shift = (day, n) =>
  new Date(Date.parse(day) + 86400000 * n).toISOString().slice(0, 10);
export const weekday = (day) => [1, 2, 3, 4, 5].includes(new Date(day).getUTCDay());
export const workday = (day) =>
  weekday(day) ? day : shift(day, new Date(day).getUTCDay() === 6 ? 2 : 1);

export function monthEnd(first) {
  const [year, month, day] = first.split('-').map(Number);
  const through = new Date(Date.UTC(year, month, day - 1));
  const lastNext = new Date(Date.UTC(year, month + 1, 0));
  return new Date(Math.min(through, lastNext)).toISOString().slice(0, 10);
}

export function bookable(slot) {
  const from = slot.start_time.slice(0, 5),
    to = slot.end_time.slice(0, 5);
  const minutes = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  return (
    weekday(slot.date) &&
    from >= '08:00' &&
    to <= '17:30' &&
    minutes(from) % 30 === 0 &&
    [30, 60].includes(minutes(to) - minutes(from))
  );
}

export const noticeHours = 2;
export const bookingNotice = `Request a consultation at least ${noticeHours} hours in advance. Your advisor will review your request.`;

export function meetsNotice(slot, now = Date.now()) {
  return Date.parse(slot.date + 'T' + slot.start_time + '+08:00') >= now + noticeHours * 3600000;
}

export function availableToStudents(slot, now = Date.now()) {
  return (
    !slot.private &&
    !slot.is_booked &&
    bookable(slot) &&
    meetsNotice(slot, now)
  );
}
