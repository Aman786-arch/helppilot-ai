import { defineConfig } from "prisma/config";

// Deliberately does not auto-load .env or contact a database. Offline scripts override the URL.
// Future operational commands must receive DATABASE_URL explicitly in their process environment.
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: { url: process.env.DATABASE_URL },
});
