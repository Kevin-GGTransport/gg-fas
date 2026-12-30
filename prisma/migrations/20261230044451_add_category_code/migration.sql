-- AlterTable
ALTER TABLE "category" ADD COLUMN     "code" VARCHAR(50);

-- 存量数据补「目录章节式」编号：顶层按类型内顺序 10 / 20 / 30…，子条目 10-1 / 10-2…
WITH tops AS (
  SELECT id, (ROW_NUMBER() OVER (PARTITION BY category_type ORDER BY sort_order, id) * 10)::text AS new_code
  FROM "category"
  WHERE parent_id IS NULL
)
UPDATE "category" AS c
SET code = t.new_code
FROM tops AS t
WHERE c.id = t.id;

WITH kids AS (
  SELECT
    c.id,
    p.code AS parent_code,
    ROW_NUMBER() OVER (PARTITION BY c.parent_id ORDER BY c.sort_order, c.id)::text AS rn
  FROM "category" AS c
  JOIN "category" AS p ON p.id = c.parent_id
)
UPDATE "category" AS c
SET code = k.parent_code || '-' || k.rn
FROM kids AS k
WHERE c.id = k.id;
