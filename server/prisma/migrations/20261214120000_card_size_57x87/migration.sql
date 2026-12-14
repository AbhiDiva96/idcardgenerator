-- Standard card size is now 57 x 87 mm (was 53.98 x 85.6). Only designs still on the old standard are changed.
-- Field positions are percentages; the photo box is in mm, so it is scaled with the card.
UPDATE "CardTemplate" SET
  "widthMm" = CASE WHEN "widthMm" < "heightMm" THEN 57 ELSE 87 END,
  "heightMm" = CASE WHEN "widthMm" < "heightMm" THEN 87 ELSE 57 END,
  "configJson" = jsonb_set(jsonb_set("configJson"::jsonb,
    '{photo,widthMm}', to_jsonb(round((("configJson"::jsonb #>> '{photo,widthMm}')::numeric) * CASE WHEN "widthMm" < "heightMm" THEN 57 / 53.98 ELSE 87 / 85.6 END, 2))),
    '{photo,heightMm}', to_jsonb(round((("configJson"::jsonb #>> '{photo,heightMm}')::numeric) * CASE WHEN "widthMm" < "heightMm" THEN 87 / 85.6 ELSE 57 / 53.98 END, 2))),
  "version" = "version" + 1
WHERE (abs("widthMm" - 53.98) < 0.01 AND abs("heightMm" - 85.6) < 0.01)
   OR (abs("widthMm" - 85.6) < 0.01 AND abs("heightMm" - 53.98) < 0.01);

ALTER TABLE "CardTemplate" ALTER COLUMN "widthMm" SET DEFAULT 57, ALTER COLUMN "heightMm" SET DEFAULT 87;

UPDATE "PlatformSetting"
SET "valueJson" = "valueJson"::jsonb || '{"defaultCardWidthMm": 57, "defaultCardHeightMm": 87}'::jsonb
WHERE "key" = 'platform_config';
