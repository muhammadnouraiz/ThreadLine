-- CreateTable
CREATE TABLE "LoginGuard" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "failedCount" INTEGER NOT NULL DEFAULT 0,
    "lockedUntil" TIMESTAMP(3),

    CONSTRAINT "LoginGuard_pkey" PRIMARY KEY ("id")
);
