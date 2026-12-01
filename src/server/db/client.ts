import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { requireEnvironment } from "@/server/platform/environment";

let database: ReturnType<typeof drizzle> | undefined;

export function getDatabase() {
  if (!database) {
    const url = requireEnvironment("databaseUrl");
    const sql = postgres(url, {
      prepare: true,
      max: 10,
      idle_timeout: 20,
      connect_timeout: 10,
    });
    database = drizzle(sql);
  }
  return database;
}
