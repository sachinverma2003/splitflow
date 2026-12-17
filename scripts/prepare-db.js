/* eslint-disable @typescript-eslint/no-require-imports */
const fs = require("fs");
const path = require("path");
const { execSync } = require("child_process");

const schemaPath = path.join(__dirname, "..", "prisma", "schema.prisma");
let schema = fs.readFileSync(schemaPath, "utf8");

let dbUrl = process.env.DATABASE_URL || "";

if (!dbUrl) {
  const envFiles = [".env.local", ".env.production", ".env"];
  for (const file of envFiles) {
    const p = path.join(__dirname, "..", file);
    if (fs.existsSync(p)) {
      const content = fs.readFileSync(p, "utf8");
      const match = content.match(/^DATABASE_URL=["']?([^"'\r\n]+)["']?/m);
      if (match) {
        dbUrl = match[1];
        break;
      }
    }
  }
}

const isPostgres = dbUrl.startsWith("postgresql://") || dbUrl.startsWith("postgres://");

if (isPostgres) {
  console.log("⚡ Configuring Prisma schema for PostgreSQL database...");
  schema = schema.replace(/provider\s*=\s*"sqlite"/g, 'provider = "postgresql"');
  schema = schema.replace(/url\s*=\s*"file:\.\/dev\.db"/g, 'url      = env("DATABASE_URL")');
} else {
  console.log("📦 Configuring Prisma schema for SQLite database...");
  schema = schema.replace(/provider\s*=\s*"postgresql"/g, 'provider = "sqlite"');
  schema = schema.replace(/url\s*=\s*env\("DATABASE_URL"\)/g, 'url      = "file:./dev.db"');
}

fs.writeFileSync(schemaPath, schema);
console.log("✔ Prisma schema prepared successfully.");

const shouldPush = process.argv.includes("--push");
if (shouldPush && process.env.VERCEL === "1" && isPostgres) {
  const pushUrl =
    process.env.DATABASE_URL_UNPOOLED ||
    process.env.POSTGRES_URL_NON_POOLING ||
    process.env.DATABASE_URL;
  const additiveSql = `
ALTER TABLE "Expense" ADD COLUMN IF NOT EXISTS "notes" TEXT;

CREATE TABLE IF NOT EXISTS "ExpensePayer" (
  "id" TEXT NOT NULL,
  "expenseId" TEXT NOT NULL,
  "memberId" TEXT NOT NULL,
  "amountPaid" DOUBLE PRECISION NOT NULL,
  CONSTRAINT "ExpensePayer_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "ExpensePayer_expenseId_memberId_key"
  ON "ExpensePayer"("expenseId", "memberId");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ExpensePayer_expenseId_fkey') THEN
    ALTER TABLE "ExpensePayer"
      ADD CONSTRAINT "ExpensePayer_expenseId_fkey"
      FOREIGN KEY ("expenseId") REFERENCES "Expense"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ExpensePayer_memberId_fkey') THEN
    ALTER TABLE "ExpensePayer"
      ADD CONSTRAINT "ExpensePayer_memberId_fkey"
      FOREIGN KEY ("memberId") REFERENCES "Member"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
`;
  console.log("🔄 Applying non-destructive additive schema updates to PostgreSQL on Vercel...");
  execSync("npx prisma db execute --stdin --schema prisma/schema.prisma", {
    input: additiveSql,
    stdio: ["pipe", "inherit", "inherit"],
    env: { ...process.env, DATABASE_URL: pushUrl },
  });
  console.log("✔ Additive PostgreSQL schema sync complete.");
}
