// Only persist fields edited since hydration. Reminder inbox entries have
// their own authoritative service and must not cause a full state write.
export function changedFields(previous, current) {
  return Object.fromEntries(Object.entries(current).filter(([name, value]) =>
    JSON.stringify(previous[name]) !== JSON.stringify(value)));
}

export function mergeInbox(current, remote) {
  const next = [...remote, ...current.filter(item => !item.reminderId)].slice(0, 30);
  return JSON.stringify(next) === JSON.stringify(current) ? current : next;
}
