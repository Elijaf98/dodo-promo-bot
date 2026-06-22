import { eq, and, isNull, sql, count } from 'drizzle-orm';
import type { Api } from 'grammy';
import { db, pool } from '../db/connection.js';
import { users, locations, cities, promoCodes, promoTypes, adminLogs, events } from '../db/schema.js';
import { config } from '../config/index.js';
import { logger } from '../utils/logger.js';

// ============================================
// ТИПЫ
// ============================================

export interface GeneralStats {
  totalUsers: number;
  viaQr: number;
  viaDirect: number;
  clickedStart: number;
  tgSubscribed: number;
  vkSubscribed: number;
  maxSubscribed: number;
  promoIssued: number;
  todayNew: number;
  todayPromos: number;
}

export interface ButtonStat {
  eventType: string;
  total: number;
  uniqueUsers: number;
}

export interface LocationStat {
  name: string;
  slug: string;
  total: number;
  promoIssued: number;
}

export interface PromoTypeStat {
  typeName: string;
  remaining: number;
  total: number;
  issued: number;
}

export interface PromoForecast {
  avgPerDay: number;   // средний темп выдачи за последние 7 дней
  daysLeft: number;    // сколько дней хватит при текущем темпе (-1 = бесконечно)
}

export interface UploadResult {
  inserted: number;
  duplicates: number;
  duplicateCodes: string[];
  errors: number;
  totalAvailable: number;
}

export interface BloggerStat {
  sourceRef: string;
  total: number;
  promoIssued: number;
}

// ============================================
// ОБЩАЯ СТАТИСТИКА (дашборд)
// ============================================

export async function getGeneralStats(citySlug: string): Promise<GeneralStats> {
  // Получаем ID города для фильтрации промокодов
  const [city] = await db
    .select({ id: cities.id })
    .from(cities)
    .where(eq(cities.slug, citySlug))
    .limit(1);

  const cityId = city?.id;

  // Используем raw SQL через pg pool для агрегированного запроса
  const client = await pool.connect();
  try {
    const res = await client.query<{
      total_users: string;
      via_qr: string;
      via_direct: string;
      tg_subscribed: string;
      vk_subscribed: string;
      max_subscribed: string;
      promo_issued: string;
      today_new: string;
      today_promos: string;
      clicked_start: string;
    }>(`
      SELECT
        COUNT(*) as total_users,
        COUNT(*) FILTER (WHERE source_location_id IS NOT NULL) as via_qr,
        COUNT(*) FILTER (WHERE source_location_id IS NULL)     as via_direct,
        COUNT(*) FILTER (WHERE telegram_subscribed = true)     as tg_subscribed,
        COUNT(*) FILTER (WHERE vk_subscribed = true)           as vk_subscribed,
        COUNT(*) FILTER (WHERE max_subscribed = true)          as max_subscribed,
        COUNT(*) FILTER (WHERE promo_issued = true)            as promo_issued,
        COUNT(*) FILTER (WHERE created_at::date = CURRENT_DATE) as today_new,
        COUNT(*) FILTER (WHERE promo_issued = true AND created_at::date = CURRENT_DATE) as today_promos,
        (SELECT COUNT(DISTINCT user_id) FROM dodo.dodo_events WHERE event_type = 'start_flow') as clicked_start
      FROM dodo.dodo_users
    `);

    const row = res.rows[0];
    return {
      totalUsers:    parseInt(row.total_users),
      viaQr:         parseInt(row.via_qr),
      viaDirect:     parseInt(row.via_direct),
      clickedStart:  parseInt(row.clicked_start),
      tgSubscribed:  parseInt(row.tg_subscribed),
      vkSubscribed:  parseInt(row.vk_subscribed),
      maxSubscribed: parseInt(row.max_subscribed),
      promoIssued:   parseInt(row.promo_issued),
      todayNew:      parseInt(row.today_new),
      todayPromos:   parseInt(row.today_promos),
    };
  } finally {
    client.release();
  }
}

// ============================================
// СТАТИСТИКА ПО ТОЧКАМ
// ============================================

export async function getLocationStats(citySlug: string): Promise<LocationStat[]> {
  const client = await pool.connect();
  try {
    const res = await client.query<{
      name: string;
      slug: string;
      total: string;
      promo_issued: string;
    }>(`
      SELECT
        l.name,
        l.slug,
        COUNT(u.id) as total,
        COUNT(u.id) FILTER (WHERE u.promo_issued = true) as promo_issued
      FROM dodo.dodo_locations l
      LEFT JOIN dodo.dodo_users u ON u.source_location_id = l.id
      JOIN dodo.dodo_cities c ON c.id = l.city_id
      WHERE c.slug = $1
      GROUP BY l.id, l.name, l.slug
      ORDER BY total DESC
    `, [citySlug]);

    return res.rows.map(row => ({
      name:        row.name,
      slug:        row.slug,
      total:       parseInt(row.total),
      promoIssued: parseInt(row.promo_issued),
    }));
  } finally {
    client.release();
  }
}

// ============================================
// ОСТАТКИ ПРОМОКОДОВ ПО ТИПАМ
// ============================================

export async function getPromoRemaining(citySlug: string): Promise<PromoTypeStat[]> {
  const client = await pool.connect();
  try {
    const res = await client.query<{
      type_name: string;
      remaining: string;
      total: string;
      issued: string;
    }>(`
      SELECT
        pt.name as type_name,
        COUNT(*) FILTER (WHERE pc.is_used = false) as remaining,
        COUNT(*) as total,
        COUNT(*) FILTER (WHERE pc.is_used = true) as issued
      FROM dodo.dodo_promo_codes pc
      JOIN dodo.dodo_promo_types pt ON pt.id = pc.promo_type_id
      JOIN dodo.dodo_cities c ON c.id = pc.city_id
      WHERE c.slug = $1
      GROUP BY pt.id, pt.name
      ORDER BY remaining DESC
    `, [citySlug]);

    return res.rows.map(row => ({
      typeName:  row.type_name,
      remaining: parseInt(row.remaining),
      total:     parseInt(row.total),
      issued:    parseInt(row.issued),
    }));
  } finally {
    client.release();
  }
}

// ============================================
// ПРОГНОЗ ОСТАТКА ПРОМОКОДОВ
// ============================================

/**
 * Вычисляет средний темп выдачи промокодов за последние 7 дней
 * и прогнозирует на сколько дней хватит текущего остатка.
 */
export async function getPromoForecast(citySlug: string, remaining: number): Promise<PromoForecast> {
  const client = await pool.connect();
  try {
    const res = await client.query<{ issued_last_7d: string }>(`
      SELECT COUNT(pc.id) as issued_last_7d
      FROM dodo.dodo_promo_codes pc
      JOIN dodo.dodo_cities c ON c.id = pc.city_id
      WHERE c.slug = $1
        AND pc.is_used = true
        AND pc.used_at >= NOW() - INTERVAL '7 days'
    `, [citySlug]);

    const issued7d = parseInt(res.rows[0]?.issued_last_7d ?? '0');
    const avgPerDay = Math.round((issued7d / 7) * 10) / 10; // округляем до 0.1

    const daysLeft = avgPerDay > 0 ? Math.floor(remaining / avgPerDay) : -1;

    return { avgPerDay, daysLeft };
  } finally {
    client.release();
  }
}

// ============================================
// ЭКСПОРТ CSV
// ============================================

export async function exportUsersCsv(citySlug: string): Promise<string> {
  const client = await pool.connect();
  try {
    const res = await client.query<{
      telegram_id: string;
      username: string | null;
      first_name: string | null;
      source_location: string | null;
      tg_subscribed: boolean;
      promo_code: string | null;
      promo_type: string | null;
      joined_at: Date;
    }>(`
      SELECT
        u.telegram_id,
        u.username,
        u.first_name,
        l.slug as source_location,
        u.telegram_subscribed as tg_subscribed,
        pc.code as promo_code,
        pt.name as promo_type,
        u.created_at as joined_at
      FROM dodo.dodo_users u
      LEFT JOIN dodo.dodo_locations l ON l.id = u.source_location_id
      LEFT JOIN dodo.dodo_promo_codes pc ON pc.used_by_user_id = u.id
      LEFT JOIN dodo.dodo_promo_types pt ON pt.id = pc.promo_type_id
      ORDER BY u.created_at ASC
    `);

    const header = 'telegram_id;username;first_name;source_location;tg_subscribed;promo_code;promo_type;joined_at';
    const rows = res.rows.map(row =>
      [
        row.telegram_id,
        row.username ?? '',
        row.first_name ?? '',
        row.source_location ?? '',
        row.tg_subscribed ? 'true' : 'false',
        row.promo_code ?? '',
        row.promo_type ?? '',
        row.joined_at.toISOString().replace('T', ' ').slice(0, 16),
      ].join(';'),
    );

    return [header, ...rows].join('\n');
  } finally {
    client.release();
  }
}

// ============================================
// СТАТИСТИКА ПО БЛОГЕРАМ
// ============================================

export async function getBloggerStats(): Promise<BloggerStat[]> {
  const client = await pool.connect();
  try {
    const res = await client.query<{
      source_ref: string;
      total: string;
      promo_issued: string;
    }>(`
      SELECT
        source_ref,
        COUNT(*) as total,
        COUNT(*) FILTER (WHERE promo_issued = true) as promo_issued
      FROM dodo.dodo_users
      WHERE source_ref IS NOT NULL
        AND source_location_id IS NULL
      GROUP BY source_ref
      ORDER BY total DESC
    `);

    return res.rows.map(row => ({
      sourceRef:   row.source_ref,
      total:       parseInt(row.total),
      promoIssued: parseInt(row.promo_issued),
    }));
  } finally {
    client.release();
  }
}

// ============================================
// ЗАГРУЗКА ПРОМОКОДОВ
// ============================================

/**
 * Парсит и загружает промокоды в БД.
 * Формат: одна строка — один код, опционально `код;тип`
 * Максимум 1000 кодов за раз.
 */
export async function uploadPromoCodes(
  text: string,
  citySlug: string,
  adminId: number,
): Promise<UploadResult> {
  // Найти город
  const [city] = await db
    .select({ id: cities.id })
    .from(cities)
    .where(eq(cities.slug, citySlug))
    .limit(1);

  if (!city) {
    throw new Error(`Город ${citySlug} не найден`);
  }

  // Найти дефолтный тип промокода (первый активный)
  const [defaultType] = await db
    .select({ id: promoTypes.id, name: promoTypes.name })
    .from(promoTypes)
    .where(eq(promoTypes.isActive, true))
    .limit(1);

  if (!defaultType) {
    throw new Error('Нет активных типов промокодов в БД');
  }

  // Парсинг строк
  const lines = text
    .split('\n')
    .map(l => l.trim())
    .filter(l => l.length > 0)
    .slice(0, 1000); // максимум 1000 кодов

  let inserted = 0;
  let duplicates = 0;
  const duplicateCodes: string[] = [];
  let errors = 0;

  for (const line of lines) {
    const parts = line.split(';');
    const code = parts[0]?.trim();

    if (!code || code.length < 1) {
      errors++;
      continue;
    }

    try {
      const result = await db
        .insert(promoCodes)
        .values({
          code,
          promoTypeId: defaultType.id,
          cityId: city.id,
          isUsed: false,
          loadedByAdmin: adminId,
        })
        .onConflictDoNothing()
        .returning({ id: promoCodes.id });

      if (result.length > 0) {
        inserted++;
      } else {
        duplicates++;
        duplicateCodes.push(code);
      }
    } catch {
      errors++;
    }
  }

  // Посчитать итоговый остаток
  const client = await pool.connect();
  let totalAvailable = 0;
  try {
    const res = await client.query<{ cnt: string }>(
      `SELECT COUNT(*) as cnt FROM dodo.dodo_promo_codes WHERE city_id = $1 AND is_used = false`,
      [city.id],
    );
    totalAvailable = parseInt(res.rows[0].cnt);
  } finally {
    client.release();
  }

  logger.info({ citySlug, inserted, duplicates, errors, adminId }, 'Промокоды загружены');
  return { inserted, duplicates, duplicateCodes, errors, totalAvailable };
}

// ============================================
// ТРЕКИНГ СОБЫТИЙ / НАЖАТИЙ КНОПОК
// ============================================

/**
 * Пишет событие в dodo_events по telegram_id пользователя.
 * Fire-and-forget: никогда не бросает, не блокирует ответ боту.
 */
export async function trackEvent(telegramId: number, eventType: string): Promise<void> {
  try {
    const client = await pool.connect();
    try {
      await client.query(
        `INSERT INTO dodo.dodo_events (user_id, event_type)
         SELECT id, $2 FROM dodo.dodo_users WHERE telegram_id = $1`,
        [telegramId, eventType],
      );
    } finally {
      client.release();
    }
  } catch (err) {
    logger.error({ err, eventType, telegramId }, 'Ошибка trackEvent');
  }
}

export async function getButtonStats(): Promise<ButtonStat[]> {
  const client = await pool.connect();
  try {
    const res = await client.query<{
      event_type: string;
      total: string;
      unique_users: string;
    }>(`
      SELECT
        event_type,
        COUNT(*)                as total,
        COUNT(DISTINCT user_id) as unique_users
      FROM dodo.dodo_events
      GROUP BY event_type
      ORDER BY total DESC
    `);
    return res.rows.map(row => ({
      eventType:   row.event_type,
      total:       parseInt(row.total),
      uniqueUsers: parseInt(row.unique_users),
    }));
  } finally {
    client.release();
  }
}

// ============================================
// ЛОГ ДЕЙСТВИЙ АДМИНА
// ============================================

export async function logAdminAction(
  adminId: number,
  action: string,
  details: Record<string, unknown>,
): Promise<void> {
  try {
    await db.insert(adminLogs).values({
      adminTelegramId: adminId,
      action,
      details,
    });
  } catch (err) {
    logger.error({ err }, 'Ошибка записи admin log');
  }
}

// ============================================
// АЛЕРТ: МАЛО ПРОМОКОДОВ
// ============================================

export async function notifyAdminsLowStock(
  api: Api,
  citySlug: string,
  remaining: number,
): Promise<void> {
  const emoji = remaining === 0 ? '🚨' : '⚠️';
  const msg =
    remaining === 0
      ? `🚨 Промокоды в <b>${citySlug}</b> закончились! Срочно загрузи новые: /admin`
      : `⚠️ Осталось <b>${remaining}</b> промокодов в ${citySlug}. Пора загрузить новые: /admin`;

  for (const adminId of config.ADMIN_IDS) {
    try {
      await api.sendMessage(adminId, msg, { parse_mode: 'HTML' });
    } catch (err) {
      logger.error({ err, adminId }, 'Не удалось отправить алерт админу');
    }
  }
}
