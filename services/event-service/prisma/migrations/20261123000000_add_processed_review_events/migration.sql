CREATE TABLE "processed_review_events" (
  "event_id" UUID NOT NULL,
  "target_id" UUID NOT NULL,
  "rating" INTEGER NOT NULL,
  "aggregate_avg" DOUBLE PRECISION NOT NULL,
  "event_timestamp" TIMESTAMP(3) NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "processed_review_events_pkey" PRIMARY KEY ("event_id")
);

CREATE INDEX "idx_processed_reviews_target_time" ON "processed_review_events"("target_id", "event_timestamp");
