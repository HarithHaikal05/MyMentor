function getTimeGroup(isoDate, now = new Date()) {
  if (!isoDate) return { key: 'older', label: 'Older' };
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return { key: 'older', label: 'Older' };

  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfDate = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const diffDays = Math.floor((startOfToday - startOfDate) / 86400000);

  if (diffDays <= 0) return { key: 'today', label: 'Today' };
  if (diffDays === 1) return { key: 'yesterday', label: 'Yesterday' };
  if (diffDays <= 6) return { key: 'this_week', label: 'This Week' };
  if (diffDays <= 13) return { key: 'last_week', label: 'Last Week' };

  const sameYear = date.getFullYear() === now.getFullYear();
  if (sameYear && date.getMonth() === now.getMonth()) {
    return { key: 'this_month', label: 'This Month' };
  }

  const prevMonthDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  if (
    date.getFullYear() === prevMonthDate.getFullYear() &&
    date.getMonth() === prevMonthDate.getMonth()
  ) {
    return { key: 'last_month', label: 'Last Month' };
  }

  const monthKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
  const label = date.toLocaleDateString(
    'en-US',
    sameYear ? { month: 'long' } : { month: 'long', year: 'numeric' }
  );
  return { key: `month-${monthKey}`, label };
}

export function groupAlertsByPeriod(alerts) {
  const now = new Date();
  const groupMap = new Map();

  for (const item of alerts) {
    const { key, label } = getTimeGroup(item.created_at, now);
    if (!groupMap.has(key)) {
      groupMap.set(key, { key, label, items: [], unreadCount: 0 });
    }
    const group = groupMap.get(key);
    group.items.push(item);
    if (!item.is_read) {
      group.unreadCount += 1;
    }
  }

  return Array.from(groupMap.values());
}
