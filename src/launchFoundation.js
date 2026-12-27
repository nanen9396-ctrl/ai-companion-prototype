export function buildCloudState({
  messages,
  memoryItems,
  notifications,
  preferences,
  tasks,
  livingGame,
  modelTone,
  appearance,
  freeMessagesSent,
}) {
  return {
    messages,
    memories: memoryItems,
    notifications,
    preferences,
    tasks: tasks?.map(({ id, time, title, note, done }) => ({ id, time, title, note, done })),
    livingGame,
    modelTone,
    appearance,
    freeMessagesSent,
  };
}

export function shouldShowUsageReminder(startedAt, now = Date.now(), lastReminderAt = 0) {
  const twoHours = 2 * 60 * 60 * 1000;
  return now - startedAt >= twoHours && (!lastReminderAt || now - lastReminderAt >= twoHours);
}
