import { and, eq, isNull } from 'drizzle-orm';
import { db, pool } from '../db/connection.js';
import { cities, promoCodes, promoTypes, users } from '../db/schema.js';
import { logger } from '../utils/logger.js';

export type PromoIssueResult =
  | { success: true; code: string; typeName: string; typeDescription: string | null }
  | { success: false; reason: 'no_codes' | 'city_not_found' | 'error' };

/**
 * Выдаёт промокод пользователю.
 * Если промокод уже был выдан — возвращает его повторно.
 * Использует транзакцию с FOR UPDATE SKIP LOCKED для защиты от гонок.
 */
export async function issuePromoCode(userId: number, citySlug: string): Promise<PromoIssueResult> {
  try {
    // Найти город в БД
    const [city] = await db
      .select({ id: cities.id })
      .from(cities)
      .where(eq(cities.slug, citySlug))
      .limit(1);

    if (!city) {
      logger.warn({ citySlug }, 'Город не найден в БД при выдаче промокода');
      return { success: false, reason: 'city_not_found' };
    }

    // Если промокод уже выдан — вернуть его
    const [existing] = await db
      .select({ code: promoCodes.code, typeName: promoTypes.name, typeDescription: promoTypes.description })
      .from(promoCodes)
      .innerJoin(promoTypes, eq(promoCodes.promoTypeId, promoTypes.id))
      .where(eq(promoCodes.usedByUserId, userId))
      .limit(1);

    if (existing) {
      logger.info({ userId, code: existing.code }, 'Промокод уже был выдан, возвращаем повторно');
      return { success: true, code: existing.code, typeName: existing.typeName, typeDescription: existing.typeDescription };
    }

    // Выдать промокод в транзакции
    const result = await db.transaction(async (tx) => {
      // Взять первый доступный промокод города (FOR UPDATE SKIP LOCKED — защита от гонок)
      const [available] = await tx
        .select({
          id: promoCodes.id,
          code: promoCodes.code,
          promoTypeId: promoCodes.promoTypeId,
        })
        .from(promoCodes)
        .where(
          and(
            eq(promoCodes.cityId, city.id),
            eq(promoCodes.isUsed, false),
            isNull(promoCodes.usedByUserId),
          ),
        )
        .limit(1)
        .for('update', { skipLocked: true });

      if (!available) return null;

      // Отметить промокод как использованный
      await tx
        .update(promoCodes)
        .set({ isUsed: true, usedByUserId: userId, usedAt: new Date() })
        .where(eq(promoCodes.id, available.id));

      // Получить название типа промокода
      const [promoType] = await tx
        .select({ name: promoTypes.name, description: promoTypes.description })
        .from(promoTypes)
        .where(eq(promoTypes.id, available.promoTypeId));

      return { code: available.code, typeName: promoType?.name ?? 'Промокод', typeDescription: promoType?.description ?? null };
    });

    if (!result) {
      logger.warn({ userId, citySlug }, 'Промокоды закончились');
      return { success: false, reason: 'no_codes' };
    }

    // Обновить статус пользователя
    await db
      .update(users)
      .set({ promoIssued: true, allSubscribed: true, updatedAt: new Date() })
      .where(eq(users.id, userId));

    logger.info({ userId, citySlug, code: result.code }, 'Промокод выдан');
    return { success: true, code: result.code, typeName: result.typeName, typeDescription: result.typeDescription };
  } catch (error) {
    logger.error({ error, userId, citySlug }, 'Ошибка при выдаче промокода');
    return { success: false, reason: 'error' };
  }
}

/**
 * Посчитать количество доступных промокодов для города.
 * Используется для алерта при малом остатке.
 */
export async function countRemainingCodes(citySlug: string): Promise<number> {
  const client = await pool.connect();
  try {
    const res = await client.query<{ cnt: string }>(
      `SELECT COUNT(*) as cnt
       FROM dodo.dodo_promo_codes pc
       JOIN dodo.dodo_cities c ON c.id = pc.city_id
       WHERE c.slug = $1 AND pc.is_used = false`,
      [citySlug],
    );
    return parseInt(res.rows[0]?.cnt ?? '0');
  } finally {
    client.release();
  }
}
