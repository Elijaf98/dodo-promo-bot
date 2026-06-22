import * as dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const configSchema = z.object({
  // Telegram
  BOT_TOKEN: z.string().min(1, 'BOT_TOKEN не задан'),

  // Администраторы — список Telegram user ID через запятую
  ADMIN_IDS: z
    .string()
    .min(1, 'ADMIN_IDS не задан')
    .transform((s) =>
      s
        .split(',')
        .map((id) => id.trim())
        .filter(Boolean)
        .map(Number),
    ),

  // PostgreSQL
  DATABASE_URL: z.string().url('DATABASE_URL должен быть валидным URL'),
  DATABASE_SCHEMA: z.string().default('dodo'),

  // VK API (опциональные для Фазы 1)
  VK_APP_ID: z.string().optional(),
  VK_APP_SECRET: z.string().optional(),
  VK_SERVICE_KEY: z.string().optional(),
  VK_REDIRECT_URI: z.string().url().optional(),

  // Каналы: Ставрополь
  STAVROPOL_TG_CHANNEL_ID: z.string().min(1, 'STAVROPOL_TG_CHANNEL_ID не задан'),
  STAVROPOL_VK_GROUP_ID: z
    .string()
    .optional()
    .transform((s) => (s ? Number(s) : undefined)),

  // MAX (Фаза 2)
  MAX_BOT_TOKEN: z.string().optional(),
  STAVROPOL_MAX_CHANNEL_ID: z.string().optional(),

  // VK callback сервер
  VK_CALLBACK_PORT: z
    .string()
    .default('3001')
    .transform((s) => Number(s)),

  // Общие
  NODE_ENV: z.enum(['development', 'production']).default('development'),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
});

const parsed = configSchema.safeParse(process.env);

if (!parsed.success) {
  const errors = parsed.error.errors
    .map((e) => `  ${e.path.join('.')}: ${e.message}`)
    .join('\n');
  throw new Error(`Ошибка конфигурации (.env):\n${errors}`);
}

export const config = parsed.data;
export type Config = typeof config;
