UPDATE reports
SET details = json_set(
  details,
  '$.checks.performance.problems',
  (
    SELECT json_group_array(
      CASE value
        WHEN 'Slight slowdown' THEN 'slightSlowdown'
        WHEN 'Significant slowdown' THEN 'significantSlowdown'
        WHEN 'Stuttering' THEN 'stuttering'
        ELSE value
      END
    )
    FROM json_each(details, '$.checks.performance.problems')
  )
)
WHERE json_type(json_extract(details, '$.checks.performance.problems')) = 'array';--> statement-breakpoint
UPDATE reports
SET details = json_set(
  details,
  '$.checks.graphics.problems',
  (
    SELECT json_group_array(
      CASE value
        WHEN 'Missing textures' THEN 'missingTextures'
        WHEN 'Minor artifacts' THEN 'minorArtifacts'
        WHEN 'Major artifacts' THEN 'heavyArtifacts'
        WHEN 'Other' THEN 'other'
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
        WHEN 'Crackling' THEN 'crackling'
        WHEN 'Out of sync' THEN 'outOfSync'
        WHEN 'Other' THEN 'other'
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
        WHEN 'Controller not detected' THEN 'controllerNotDetected'
        WHEN 'Controller mapping' THEN 'controllerMapping'
        WHEN 'Other' THEN 'other'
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
        WHEN 'Frequent crashes' THEN 'frequentCrashes'
        WHEN 'Freezes' THEN 'freezes'
        WHEN 'Other' THEN 'other'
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
        WHEN 'Cannot load' THEN 'errorLoading'
        WHEN 'Other' THEN 'other'
        ELSE value
      END
    )
    FROM json_each(details, '$.checks.saves.problems')
  )
)
WHERE json_type(json_extract(details, '$.checks.saves.problems')) = 'array';
