CREATE TABLE "PublicMapPin" (
    "id" UUID NOT NULL,
    "ownerToken" UUID NOT NULL,
    "title" VARCHAR(120) NOT NULL,
    "description" VARCHAR(2000) NOT NULL,
    "photoMime" VARCHAR(100),
    "photoBase64" TEXT,
    "longitude" DOUBLE PRECISION NOT NULL,
    "latitude" DOUBLE PRECISION NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PublicMapPin_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PublicMapPin_ownerToken_key" ON "PublicMapPin"("ownerToken");
CREATE INDEX "PublicMapPin_createdAt_idx" ON "PublicMapPin"("createdAt");
