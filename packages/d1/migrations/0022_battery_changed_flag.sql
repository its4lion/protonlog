UPDATE reports
SET details = json_remove(
  json_set(details, '$.batteryChanged', json('true')),
  '$.checks.battery.note'
)
WHERE json_extract(details, '$.checks.battery.note') = 'Power settings were adjusted.';
