import { eq } from 'drizzle-orm';
import { db } from '../db/connection.js';
import { users, locations, type User, type Location } from '../db/schema.js';
import { logger } from '../utils/logger.js';

export interface UpsertUserData {
  telegramId: number;
  firstName?: string;
  lastName?: string;
  username?: string;
  sourceLocationId?: number;
  sourceRef?: string;       // raw slug из deep link (?start=flyer / ?start=blg_ivanov)
  sourcePlatform?: string;
}

/**
 * Создать нового пользователя или обновить существующего.
 * source_location_id, source_ref и source_platform устанавливаются только при первом визите.
 */
export async function upsertUser(data: UpsertUserData): Promise<User> {
  const { telegramId, firstName, lastName, username, sourceLocationId, sourceRef, sourcePlatform } = data;

  const [user] = await db
    .insert(users)
    .values({
      telegramId,
      firstName,
      lastName,
      username,
      sourceLocationId,
      sourceRef,
      sourcePlatform: sourcePlatform ?? 'telegram',
    })
    .onConflictDoUpdate({
      target: users.telegramId,
      set: {
        firstName,
        lastName,
        username,
        updatedAt: new Date(),
      },
    })
    .returning();

  if (!user) {
    throw new Error(`Не удалось создать/обновить пользователя ${telegramId}`);
  }

  logger.debug({ telegramId }, 'Пользователь upsert');
  return user;
}

/**
 * Найти пользователя по Telegram ID.
 */
export async function getUserByTelegramId(telegramId: number): Promise<User | null> {
  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.telegramId, telegramId))
    .limit(1);

  return user ?? null;
}

/**
 * Найти location по slug (из deep link).
 * Возвращает null если не найдена или неактивна.
 */
export async function resolveLocation(slug: string): Promise<Location | null> {
  if (!slug) return null;

  const [location] = await db
    .select()
    .from(locations)
    .where(eq(locations.slug, slug))
    .limit(1);

  if (!location) {
    logger.warn({ slug }, 'Location не найдена по slug');
    return null;
  }

  if (!location.isActive) {
    logger.warn({ slug }, 'Location неактивна');
    return null;
  }

  return location;
}

/**
 * Переключить статус рекламных рассылок пользователя.
 * Возвращает новое значение notification_enabled.
 */
export async function toggleNotifications(telegramId: number): Promise<boolean> {
  const user = await getUserByTelegramId(telegramId);
  if (!user) throw new Error('Пользователь не найден');

  const newValue = !user.notificationEnabled;
  await db
    .update(users)
    .set({ notificationEnabled: newValue, updatedAt: new Date() })
    .where(eq(users.telegramId, telegramId));

  return newValue;
}

/**
 * Обновить статус подписки пользователя.
 */
export async function updateSubscriptionStatus(
  telegramId: number,
  updates: {
    telegramSubscribed?: boolean;
    vkSubscribed?: boolean;
    maxSubscribed?: boolean;
    allSubscribed?: boolean;
  },
): Promise<void> {
  await db
    .update(users)
    .set({ ...updates, updatedAt: new Date() })
    .where(eq(users.telegramId, telegramId));
}
