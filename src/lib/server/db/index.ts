import { env } from "cloudflare:workers";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "./schema";

export const createDb = (d1: D1Database) => drizzle(d1, { schema });

export const getDb = () => createDb(env.DB);

export type Db = ReturnType<typeof getDb>;
