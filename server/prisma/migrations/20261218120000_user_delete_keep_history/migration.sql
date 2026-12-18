-- Deleting a user keeps their import and print history (the link to the person is cleared).
ALTER TABLE "ImportJob" DROP CONSTRAINT "ImportJob_uploadedById_fkey";
ALTER TABLE "ImportJob" ALTER COLUMN "uploadedById" DROP NOT NULL;
ALTER TABLE "ImportJob" ADD CONSTRAINT "ImportJob_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "CardGenerationJob" DROP CONSTRAINT "CardGenerationJob_requestedById_fkey";
ALTER TABLE "CardGenerationJob" ALTER COLUMN "requestedById" DROP NOT NULL;
ALTER TABLE "CardGenerationJob" ADD CONSTRAINT "CardGenerationJob_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
