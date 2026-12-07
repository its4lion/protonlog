UPDATE reports
SET details = json_set(
  details,
  '$.checks.graphics.problems',
  (
    SELECT json_group_array(
      CASE value
        WHEN 'Major artifacts' THEN 'heavyArtifacts'
        WHEN 'majorArtifacts' THEN 'heavyArtifacts'
        ELSE value
      END
    )
    FROM json_each(details, '$.checks.graphics.problems')
  )
)
WHERE json_type(json_extract(details, '$.checks.graphics.problems')) = 'array';--> statement-breakpoint
UPDATE reports
SET details = json_set(
  details,
  '$.checks.audio.problems',
  (
    SELECT json_group_array(
      CASE value
        WHEN 'Missing audio' THEN 'missing'
        WHEN 'missingAudio' THEN 'missing'
        ELSE value
      END
    )
    FROM json_each(details, '$.checks.audio.problems')
  )
)
WHERE json_type(json_extract(details, '$.checks.audio.problems')) = 'array';--> statement-breakpoint
UPDATE reports
SET details = json_set(
  details,
  '$.checks.controls.problems',
  (
    SELECT json_group_array(
      CASE value
        WHEN 'Input lag' THEN 'lag'
        WHEN 'inputLag' THEN 'lag'
        ELSE value
      END
    )
    FROM json_each(details, '$.checks.controls.problems')
  )
)
WHERE json_type(json_extract(details, '$.checks.controls.problems')) = 'array';--> statement-breakpoint
UPDATE reports
SET details = json_set(
  details,
  '$.checks.stability.problems',
  (
    SELECT json_group_array(
      CASE value
        WHEN 'Occasional crashes' THEN 'occasionally'
        WHEN 'occasionalCrashes' THEN 'occasionally'
        ELSE value
      END
    )
    FROM json_each(details, '$.checks.stability.problems')
  )
)
WHERE json_type(json_extract(details, '$.checks.stability.problems')) = 'array';--> statement-breakpoint
UPDATE reports
SET details = json_set(
  details,
  '$.checks.saves.problems',
  (
    SELECT json_group_array(
      CASE value
        WHEN 'Cannot save' THEN 'errorSaving'
        WHEN 'cannotSave' THEN 'errorSaving'
        WHEN 'Cannot load' THEN 'errorLoading'
        WHEN 'cannotLoad' THEN 'errorLoading'
        ELSE value
      END
    )
    FROM json_each(details, '$.checks.saves.problems')
  )
)
WHERE json_type(json_extract(details, '$.checks.saves.problems')) = 'array';
