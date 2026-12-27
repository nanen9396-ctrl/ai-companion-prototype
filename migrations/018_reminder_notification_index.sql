create index if not exists user_notifications_reminder_id_idx
  on user_notifications(reminder_id)
  where reminder_id is not null;
