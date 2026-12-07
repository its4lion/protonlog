UPDATE reports
SET details = json_set(
  details,
  '$.customizationMethods',
  (
    SELECT json_group_array(
      CASE value
        WHEN 'Changed configuration files' THEN 'configChange'
        WHEN 'Winetricks' THEN 'winetricks'
        WHEN 'Protontricks' THEN 'protontricks'
        WHEN 'Protonfixes' THEN 'protonfixes'
        WHEN 'Lutris install script' THEN 'lutris'
        WHEN 'Other' THEN 'other'
        ELSE value
      END
    )
    FROM json_each(details, '$.customizationMethods')
  )
)
WHERE json_type(json_extract(details, '$.customizationMethods')) = 'array';--> statement-breakpoint
UPDATE reports
SET details = json_set(
  details,
  '$.controlLayout',
  json_quote(CASE json_extract(details, '$.controlLayout')
    WHEN 'Official' THEN 'official'
    WHEN 'Community' THEN 'community'
    WHEN 'Custom' THEN 'custom'
    WHEN 'Official layout' THEN 'official'
    WHEN 'Community layout' THEN 'community'
    WHEN 'Custom layout' THEN 'custom'
    WHEN 'Keyboard and mouse' THEN 'keyboardAndMouse'
    WHEN 'Gamepad with trackpad' THEN 'gamepadWithMouseTrackpad'
    WHEN 'Gamepad' THEN 'gamepad'
    WHEN 'Gamepad with gyro' THEN 'gamepadWithGyro'
    WHEN 'Gamepad with joystick' THEN 'gamepadWithJoystick'
    WHEN 'Mouse only' THEN 'mouseOnly'
    ELSE json_extract(details, '$.controlLayout')
  END)
)
WHERE json_type(details, '$.controlLayout') = 'text';
