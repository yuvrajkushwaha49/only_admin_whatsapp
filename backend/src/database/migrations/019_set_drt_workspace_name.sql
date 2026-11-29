-- Update workspace name to DRT Life Sciences
UPDATE businesses
SET name = 'DRT Life Sciences',
    slug = CASE
      WHEN slug IN ('techsky', 'drt-lifesciences') THEN 'drt-life-sciences'
      ELSE slug
    END
WHERE LOWER(TRIM(name)) IN ('techsky solutions', 'drt lifesciences');
