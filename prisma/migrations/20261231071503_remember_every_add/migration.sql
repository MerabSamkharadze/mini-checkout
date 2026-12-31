-- A line used to remember only its latest add. That key is kept: its add may
-- still be sent again.

ALTER TABLE "CartItem" ADD COLUMN "addKeys" TEXT[] DEFAULT ARRAY[]::TEXT[];

UPDATE "CartItem" SET "addKeys" = ARRAY["lastAddKey"] WHERE "lastAddKey" IS NOT NULL;

ALTER TABLE "CartItem" DROP COLUMN "lastAddKey";
