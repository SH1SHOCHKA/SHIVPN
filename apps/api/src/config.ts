import "dotenv/config";
import { z } from "zod";

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(8080),
  HOST: z.string().default("0.0.0.0"),
  DATABASE_URL: z.string().min(1),
  JWT_SECRET: z.string().min(32, "JWT_SECRET must contain at least 32 characters"),
  TELEGRAM_BOT_TOKEN: z.string().min(1),
  TELEGRAM_BOT_USERNAME: z.string().optional(),
  SUPPORT_USERNAME: z.string().optional(),
  ADMIN_TELEGRAM_IDS: z.string().default(""),
  TELEGRAM_WEBHOOK_SECRET: z.string().min(1),
  MINI_APP_URL: z.string().url().optional(),
  MARZBAN_BASE_URL: z.string().url().optional(),
  MARZBAN_USERNAME: z.string().optional(),
  MARZBAN_PASSWORD: z.string().optional(),
  MARZBAN_DEFAULT_PROXIES: z.string().default("{}"),
  MARZBAN_DEFAULT_INBOUNDS: z.string().default("{}")
});

export const env = schema.parse(process.env);

export function parseJsonEnv<T>(value: string, fallback: T): T {
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}
