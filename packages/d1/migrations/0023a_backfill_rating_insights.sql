UPDATE rating_stats SET
  score = CASE
    WHEN total - unknown > 0 THEN CAST(round((works * 100.0 + tweaks * 75.0 + issues * 30.0) / (total - unknown)) AS INTEGER)
    ELSE 0
  END,
  confidence_score = CASE
    WHEN total - unknown = 0 THEN 0
    WHEN total - unknown >= 50 THEN 90
    WHEN total - unknown >= 25 THEN 80
    WHEN total - unknown >= 10 THEN 70
    WHEN total - unknown >= 5 THEN 55
    ELSE 40
  END,
  confidence = CASE
    WHEN total - unknown = 0 THEN 'inadequate'
    WHEN total - unknown >= 50 THEN 'strong'
    WHEN total - unknown >= 25 THEN 'good'
    WHEN total - unknown >= 10 THEN 'moderate'
    WHEN total - unknown >= 5 THEN 'low'
    ELSE 'low'
  END,
  trending_tier = CASE WHEN total - unknown = 0 THEN 'unrated' ELSE 'pending' END,
  trend = 'unknown';
--> statement-breakpoint
UPDATE community_rating_stats SET
  score = CASE
    WHEN total - unknown > 0 THEN CAST(round((works * 100.0 + tweaks * 75.0 + issues * 30.0) / (total - unknown)) AS INTEGER)
    ELSE 0
  END,
  confidence_score = CASE
    WHEN total - unknown = 0 THEN 0
    WHEN total - unknown >= 50 THEN 90
    WHEN total - unknown >= 25 THEN 80
    WHEN total - unknown >= 10 THEN 70
    WHEN total - unknown >= 5 THEN 55
    ELSE 40
  END,
  confidence = CASE
    WHEN total - unknown = 0 THEN 'inadequate'
    WHEN total - unknown >= 50 THEN 'strong'
    WHEN total - unknown >= 25 THEN 'good'
    WHEN total - unknown >= 10 THEN 'moderate'
    WHEN total - unknown >= 5 THEN 'low'
    ELSE 'low'
  END,
  trending_tier = CASE WHEN total - unknown = 0 THEN 'unrated' ELSE 'pending' END,
  trend = 'unknown';
