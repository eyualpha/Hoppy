CREATE TYPE "EventStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'CANCELLED', 'COMPLETED');
CREATE TYPE "RsvpStatus" AS ENUM ('GOING', 'MAYBE', 'NOT_GOING');

CREATE TABLE "events" (
  "id" UUID NOT NULL,
  "title" VARCHAR(255) NOT NULL,
  "description" TEXT NOT NULL,
  "hobby_id" VARCHAR(255) NOT NULL,
  "organizer_id" UUID NOT NULL,
  "city" VARCHAR(100) NOT NULL,
  "address" VARCHAR(500) NOT NULL,
  "latitude" DOUBLE PRECISION NOT NULL,
  "longitude" DOUBLE PRECISION NOT NULL,
  "start_date" TIMESTAMP(3) NOT NULL,
  "end_date" TIMESTAMP(3),
  "max_attendees" INTEGER NOT NULL DEFAULT 20,
  "current_attendees" INTEGER NOT NULL DEFAULT 0,
  "status" "EventStatus" NOT NULL DEFAULT 'PUBLISHED',
  "average_rating" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "image_url" VARCHAR(500),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "events_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "idx_events_hobby" ON "events"("hobby_id");
CREATE INDEX "idx_events_city_start" ON "events"("city", "start_date");
CREATE INDEX "idx_events_organizer" ON "events"("organizer_id");
CREATE INDEX "idx_event_geo" ON "events"("latitude", "longitude");

CREATE TABLE "rsvps" (
  "id" UUID NOT NULL,
  "event_id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "status" "RsvpStatus" NOT NULL DEFAULT 'GOING',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "rsvps_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "rsvps_event_id_fkey" FOREIGN KEY ("event_id")
    REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "uq_rsvps_event_user" UNIQUE ("event_id", "user_id")
);

CREATE INDEX "idx_rsvps_user" ON "rsvps"("user_id");

CREATE TABLE "event_outbox" (
  "event_id" UUID NOT NULL,
  "event_type" VARCHAR(100) NOT NULL,
  "payload" JSONB NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "published_at" TIMESTAMP(3),
  CONSTRAINT "event_outbox_pkey" PRIMARY KEY ("event_id")
);

CREATE INDEX "idx_event_outbox_pending" ON "event_outbox"("published_at", "created_at");
