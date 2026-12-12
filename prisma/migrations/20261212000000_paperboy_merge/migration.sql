-- Paperboy unified briefing hub schema migration
-- Safe to run against an existing arxiv-agent PostgreSQL database.

CREATE TABLE IF NOT EXISTS "Digest" (
  "id" TEXT NOT NULL,
  "type" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "periodStart" TIMESTAMP(3) NOT NULL,
  "periodEnd" TIMESTAMP(3) NOT NULL,
  "overview" TEXT NOT NULL,
  "contentJson" JSONB NOT NULL,
  "emailSent" BOOLEAN NOT NULL DEFAULT false,
  "emailSentAt" TIMESTAMP(3),
  "hadImage" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Digest_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "RssSource" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "url" TEXT NOT NULL,
  "mode" TEXT NOT NULL DEFAULT 'digest',
  "maxItems" INTEGER NOT NULL DEFAULT 5,
  "filterRecentOnly" BOOLEAN NOT NULL DEFAULT true,
  "enabled" BOOLEAN NOT NULL DEFAULT true,
  "textProvider" TEXT,
  "textModel" TEXT,
  "textBaseUrl" TEXT,
  "textApiKeyEnc" TEXT,
  "aiContextWindow" INTEGER,
  "aiMaxTokens" INTEGER,
  "aiTemperature" DOUBLE PRECISION,
  "textParams" JSONB,
  "systemPrompt" TEXT,
  "userPromptTemplate" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "RssSource_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "RssEntry" (
  "id" TEXT NOT NULL,
  "sourceId" TEXT NOT NULL,
  "guidOrLink" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "link" TEXT NOT NULL,
  "publishedAt" TIMESTAMP(3) NOT NULL,
  "rawContent" TEXT,
  "truncated" BOOLEAN NOT NULL DEFAULT false,
  "modelUsed" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "RssEntry_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "NewsItem" (
  "id" TEXT NOT NULL,
  "entryId" TEXT NOT NULL,
  "sourceId" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "category" TEXT NOT NULL DEFAULT '其他新闻',
  "summary" TEXT NOT NULL,
  "url" TEXT NOT NULL,
  "publishedAt" TIMESTAMP(3) NOT NULL,
  "eventFingerprint" TEXT,
  "aiImportance" TEXT NOT NULL DEFAULT 'normal',
  "importanceOverride" TEXT,
  "importanceRule" TEXT,
  "importanceReason" TEXT,
  "overrideNote" TEXT,
  "overrideAt" TIMESTAMP(3),
  "isRead" BOOLEAN NOT NULL DEFAULT false,
  "isStarred" BOOLEAN NOT NULL DEFAULT false,
  "digestedAt" TIMESTAMP(3),
  "alertedAt" TIMESTAMP(3),
  "suppressedReason" TEXT,
  "digestId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "NewsItem_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "Paper" ADD COLUMN IF NOT EXISTS "aiImportance" TEXT NOT NULL DEFAULT 'normal';
ALTER TABLE "Paper" ADD COLUMN IF NOT EXISTS "importanceOverride" TEXT;
ALTER TABLE "Paper" ADD COLUMN IF NOT EXISTS "importanceRule" TEXT;
ALTER TABLE "Paper" ADD COLUMN IF NOT EXISTS "importanceReason" TEXT;
ALTER TABLE "Paper" ADD COLUMN IF NOT EXISTS "overrideNote" TEXT;
ALTER TABLE "Paper" ADD COLUMN IF NOT EXISTS "overrideAt" TIMESTAMP(3);
ALTER TABLE "Paper" ADD COLUMN IF NOT EXISTS "isRead" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Paper" ADD COLUMN IF NOT EXISTS "isStarred" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Paper" ADD COLUMN IF NOT EXISTS "digestedAt" TIMESTAMP(3);
ALTER TABLE "Paper" ADD COLUMN IF NOT EXISTS "alertedAt" TIMESTAMP(3);
ALTER TABLE "Paper" ADD COLUMN IF NOT EXISTS "digestId" TEXT;

-- Mark pre-existing papers as already archived so the first merged cron does not sweep legacy history.
UPDATE "Paper"
SET "digestedAt" = "createdAt"
WHERE "digestedAt" IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "RssSource_url_key" ON "RssSource"("url");
CREATE UNIQUE INDEX IF NOT EXISTS "RssEntry_sourceId_guidOrLink_key" ON "RssEntry"("sourceId", "guidOrLink");
CREATE INDEX IF NOT EXISTS "RssEntry_publishedAt_idx" ON "RssEntry"("publishedAt");
CREATE INDEX IF NOT EXISTS "NewsItem_digestedAt_idx" ON "NewsItem"("digestedAt");
CREATE INDEX IF NOT EXISTS "NewsItem_alertedAt_idx" ON "NewsItem"("alertedAt");
CREATE INDEX IF NOT EXISTS "NewsItem_publishedAt_idx" ON "NewsItem"("publishedAt");
CREATE INDEX IF NOT EXISTS "NewsItem_overrideAt_idx" ON "NewsItem"("overrideAt");
CREATE INDEX IF NOT EXISTS "Paper_digestedAt_idx" ON "Paper"("digestedAt");
CREATE INDEX IF NOT EXISTS "Paper_publishedAt_idx" ON "Paper"("publishedAt");
CREATE INDEX IF NOT EXISTS "Paper_overrideAt_idx" ON "Paper"("overrideAt");
CREATE INDEX IF NOT EXISTS "Digest_type_createdAt_idx" ON "Digest"("type", "createdAt");

DO $$ BEGIN
  ALTER TABLE "Paper" ADD CONSTRAINT "Paper_digestId_fkey"
    FOREIGN KEY ("digestId") REFERENCES "Digest"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "RssEntry" ADD CONSTRAINT "RssEntry_sourceId_fkey"
    FOREIGN KEY ("sourceId") REFERENCES "RssSource"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "NewsItem" ADD CONSTRAINT "NewsItem_entryId_fkey"
    FOREIGN KEY ("entryId") REFERENCES "RssEntry"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "NewsItem" ADD CONSTRAINT "NewsItem_sourceId_fkey"
    FOREIGN KEY ("sourceId") REFERENCES "RssSource"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "NewsItem" ADD CONSTRAINT "NewsItem_digestId_fkey"
    FOREIGN KEY ("digestId") REFERENCES "Digest"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
