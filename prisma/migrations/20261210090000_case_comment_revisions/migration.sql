-- Leave historical Comment rows and the old application's INSERT shape untouched.
CREATE TABLE "CommentAuthor" (
  "commentId" TEXT NOT NULL,
  "authorId" INTEGER,
  CONSTRAINT "CommentAuthor_pkey" PRIMARY KEY ("commentId"),
  CONSTRAINT "CommentAuthor_commentId_fkey" FOREIGN KEY ("commentId")
    REFERENCES "Comment"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "CommentAuthor_authorId_fkey" FOREIGN KEY ("authorId")
    REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX "CommentAuthor_authorId_idx" ON "CommentAuthor"("authorId");

CREATE TABLE "CommentRevision" (
  "commentId" TEXT NOT NULL,
  "version" INTEGER NOT NULL,
  "previousText" TEXT NOT NULL,
  "editedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "editorId" INTEGER NOT NULL,
  "editorName" TEXT NOT NULL,
  CONSTRAINT "CommentRevision_pkey" PRIMARY KEY ("commentId","version"),
  CONSTRAINT "CommentRevision_commentId_fkey" FOREIGN KEY ("commentId")
    REFERENCES "Comment"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
