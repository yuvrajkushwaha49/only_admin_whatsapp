-- Update DRT Life Sciences Owner from Vikram Malhotra (Owner) to Mr. Rakesh
UPDATE businesses
SET name = 'DRT Life Sciences',
    slug = CASE
      WHEN slug IN ('techsky', 'drt-lifesciences') THEN 'drt-life-sciences'
      ELSE slug
    END
WHERE id = 2;

UPDATE users
SET name = 'Mr. Rakesh',
    email = 'info@drtlifesciences.com'
WHERE id = 5
   OR (
     business_id = 2
     AND role = 'owner'
     AND (
       LOWER(TRIM(email)) IN ('info@drtlifesciences.com', 'vikram@techsky.io')
       OR LOWER(TRIM(name)) = 'vikram malhotra (owner)'
     )
   );

UPDATE audit_logs
SET details = JSON_SET(details, '$.message', 'Mr. Rakesh logged into DRT Life Sciences workspace')
WHERE business_id = 2
  AND user_id = 5
  AND action = 'USER_LOGIN'
  AND CAST(details AS CHAR) LIKE '%Vikram Malhotra%';
