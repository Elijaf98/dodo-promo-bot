/**
 * Seed-скрипт: вставляет тестовые данные в БД.
 * Запуск: npx tsx src/scripts/seed.ts
 */
import 'dotenv/config';
import { Pool } from 'pg';

const DATABASE_URL = process.env.DATABASE_URL!;
const pool = new Pool({ connectionString: DATABASE_URL });

async function seed() {
  const client = await pool.connect();
  try {
    console.log('Подключение к БД...');

    // 1. Вставить город (если ещё нет)
    const cityResult = await client.query(`
      INSERT INTO dodo.dodo_cities (slug, name, telegram_channel_id, is_active)
      VALUES ('stavropol', 'Ставрополь', '-1003944632714', true)
      ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name
      RETURNING id, slug
    `);
    const cityId = cityResult.rows[0].id;
    console.log(`Город: id=${cityId}, slug=${cityResult.rows[0].slug}`);

    // 2. Вставить тип промокода (если ещё нет)
    const typeResult = await client.query(`
      INSERT INTO dodo.dodo_promo_types (name, description, is_active)
      VALUES ('Промо-акция апрель 2026', 'Бесплатная пицца Маргарита за подписку', true)
      ON CONFLICT DO NOTHING
      RETURNING id, name
    `);

    let promoTypeId: number;
    if (typeResult.rows.length > 0) {
      promoTypeId = typeResult.rows[0].id;
      console.log(`Тип промокода создан: id=${promoTypeId}`);
    } else {
      const existing = await client.query(`
        SELECT id FROM dodo.dodo_promo_types WHERE name = 'Промо-акция апрель 2026' LIMIT 1
      `);
      promoTypeId = existing.rows[0].id;
      console.log(`Тип промокода уже есть: id=${promoTypeId}`);
    }

    // 3. Вставить 10 тестовых промокодов
    const codes = [
      'DODO-TEST-001',
      'DODO-TEST-002',
      'DODO-TEST-003',
      'DODO-TEST-004',
      'DODO-TEST-005',
      'DODO-TEST-006',
      'DODO-TEST-007',
      'DODO-TEST-008',
      'DODO-TEST-009',
      'DODO-TEST-010',
    ];

    let inserted = 0;
    for (const code of codes) {
      const r = await client.query(
        `INSERT INTO dodo.dodo_promo_codes (code, promo_type_id, city_id, is_used)
         VALUES ($1, $2, $3, false)
         ON CONFLICT (code) DO NOTHING`,
        [code, promoTypeId, cityId],
      );
      if (r.rowCount && r.rowCount > 0) inserted++;
    }
    console.log(`Промокоды: вставлено ${inserted} новых (из ${codes.length})`);

    // 4. Проверка
    const check = await client.query(`
      SELECT COUNT(*) as total, COUNT(*) FILTER (WHERE is_used = false) as available
      FROM dodo.dodo_promo_codes
      WHERE city_id = $1
    `, [cityId]);
    console.log(`Промокоды в БД: всего=${check.rows[0].total}, доступно=${check.rows[0].available}`);

    console.log('\n✅ Seed завершён успешно!');
  } finally {
    client.release();
    await pool.end();
  }
}

seed().catch((err) => {
  console.error('❌ Ошибка seed:', err);
  process.exit(1);
});
