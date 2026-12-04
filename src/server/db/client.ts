import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { requireEnvironment } from "@/server/platform/environment";
import { buildConnectionOptions } from "@/server/db/connection-options";

let database: ReturnType<typeof drizzle> | undefined;

export function getDatabase() {
  if (!database) {
    const url = requireEnvironment("databaseUrl");
    const { ssl, max } = buildConnectionOptions(url);
    const sql = postgres(url, {
      prepare: true,
      max,
      ssl,
      idle_timeout: 20,
      connect_timeout: 10,
    });
    database = drizzle(sql);
  }
  return database;
}
