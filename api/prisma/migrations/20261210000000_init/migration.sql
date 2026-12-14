-- CreateTable
CREATE TABLE "fields" (
    "id" INTEGER NOT NULL,
    "nombre" TEXT NOT NULL,
    "cultivo" TEXT NOT NULL,
    "geometry" JSONB NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fields_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "monitoring_records" (
    "id" UUID NOT NULL,
    "field_id" INTEGER NOT NULL,
    "pest" TEXT NOT NULL,
    "count" INTEGER NOT NULL,
    "observation" TEXT,
    "photo_url" TEXT,
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "accuracy" DOUBLE PRECISION,
    "recorded_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "monitoring_records_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "monitoring_records_field_id_recorded_at_created_at_idx" ON "monitoring_records"("field_id", "recorded_at" DESC, "created_at" DESC);

-- AddForeignKey
ALTER TABLE "monitoring_records" ADD CONSTRAINT "monitoring_records_field_id_fkey" FOREIGN KEY ("field_id") REFERENCES "fields"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Add check constraint for count range [0, 50] at DB level as extra defense in depth
ALTER TABLE "monitoring_records" ADD CONSTRAINT "monitoring_records_count_check" CHECK ("count" >= 0 AND "count" <= 50);
