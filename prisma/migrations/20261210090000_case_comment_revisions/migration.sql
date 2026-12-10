BEGIN;

-- Authorship cannot be inferred safely from the legacy display label.
ALTER TABLE "Comment"
  ADD COLUMN "authorId" INTEGER,
  ADD COLUMN "version" INTEGER NOT NULL DEFAULT 0;

CREATE INDEX "Comment_authorId_idx" ON "Comment"("authorId");

ALTER TABLE "Comment"
  ADD CONSTRAINT "Comment_authorId_fkey" FOREIGN KEY ("authorId")
  REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "CommentRevision" (
  "commentId" TEXT NOT NULL,
  "version" INTEGER NOT NULL,
  "previousText" TEXT NOT NULL,
  "editedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "editorId" INTEGER NOT NULL,
  "editorName" TEXT NOT NULL,
  CONSTRAINT "CommentRevision_pkey" PRIMARY KEY ("commentId", "version"),
  CONSTRAINT "CommentRevision_commentId_fkey" FOREIGN KEY ("commentId")
    REFERENCES "Comment"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

COMMIT;
