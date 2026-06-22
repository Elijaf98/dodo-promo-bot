import { Composer, InputFile } from 'grammy';
import type { MyContext } from '../context.js';
import { adminOnly, isAdmin } from '../middleware/auth.js';
import {
  adminReplyKeyboard,
  adminStatsInline,
  adminUploadInline,
  broadcastConfirmKeyboard,
} from '../keyboards/index.js';
import {
  getGeneralStats,
  getLocationStats,
  getPromoRemaining,
  getPromoForecast,
  getBloggerStats,
  getButtonStats,
  exportUsersCsv,
  uploadPromoCodes,
  logAdminAction,
  type GeneralStats,
  type LocationStat,
  type PromoTypeStat,
  type PromoForecast,
  type BloggerStat,
  type ButtonStat,
  type UploadResult,
} from '../../services/analytics.js';
import {
  countEligibleUsers,
  getEligibleUserIds,
  sendBroadcast,
  saveBroadcast,
  type BroadcastDraft,
} from '../../services/broadcast.js';
import { logger } from '../../utils/logger.js';

export const adminRouter = new Composer<MyContext>();

const uploadPending = new Map<number, 'stavropol'>();
const broadcastPending = new Set<number>();           // ждём контент рассылки
const broadcastDrafts = new Map<number, BroadcastDraft>(); // ждём подтверждения

// ============================================
// ФОРМАТИРОВАНИЕ ТЕКСТОВ
// ============================================

function pct(part: number, total: number): string {
  if (total === 0) return '0%';
  return `${Math.round((part / total) * 100)}%`;
}

function formatGeneralStats(s: GeneralStats): string {
  return (
    `📊 <b>Статистика — Ставрополь</b>\n` +
    `━━━━━━━━━━━━━━━━━━━━━\n` +
    `👥 Всего в боте: <b>${s.totalUsers}</b>\n` +
    `   📲 QR с листовок: ${s.viaQr} (${pct(s.viaQr, s.totalUsers)})\n` +
    `   🔗 Прямая ссылка: ${s.viaDirect} (${pct(s.viaDirect, s.totalUsers)})\n\n` +
    `🔽 <b>Воронка:</b>\n` +
    `   1️⃣ Запустили бот:        ${s.totalUsers}\n` +
    `   2️⃣ Нажали «Начать»:      ${s.clickedStart} (${pct(s.clickedStart, s.totalUsers)})\n` +
    `   3️⃣ Подписались TG:       ${s.tgSubscribed} (${pct(s.tgSubscribed, s.totalUsers)})\n` +
    (s.vkSubscribed > 0  ? `   4️⃣ Подписались VK:        ${s.vkSubscribed} (${pct(s.vkSubscribed, s.totalUsers)})\n`  : '') +
    (s.maxSubscribed > 0 ? `   5️⃣ Подписались MAX:       ${s.maxSubscribed} (${pct(s.maxSubscribed, s.totalUsers)})\n` : '') +
    `   ✅ Получили промокод:    ${s.promoIssued} (${pct(s.promoIssued, s.totalUsers)})\n\n` +
    `📅 Сегодня: +${s.todayNew} новых / +${s.todayPromos} промо`
  );
}

const EVENT_LABELS: Record<string, string> = {
  start:                '🍕 /start',
  start_flow:           '🚀 Начать',
  check_tg:             '✅ Я подписался (TG)',
  show_addresses:       '📍 Адреса пиццерий',
  copy_promo:           '📋 Скопировать промокод',
  toggle_notifications: '🔔 Уведомления вкл/выкл',
};

function formatButtonStats(stats: ButtonStat[]): string {
  if (stats.length === 0) {
    return '🖱 <b>Нажатия кнопок</b>\n\nДанных пока нет.';
  }
  const lines = stats.map(s => {
    const label = EVENT_LABELS[s.eventType] ?? s.eventType;
    return `${label}: <b>${s.total}</b> раз (${s.uniqueUsers} уник.)`;
  });
  return `🖱 <b>Нажатия кнопок:</b>\n\n${lines.join('\n')}`;
}

function formatLocationStats(locations: LocationStat[]): string {
  if (locations.length === 0) {
    return '📍 <b>По точкам — Ставрополь</b>\n\nТочки не найдены.';
  }

  const lines = locations.map(
    (l) =>
      `🏪 ${l.name} (<code>${l.slug}</code>): ${l.total} → ${l.promoIssued} промо (${pct(l.promoIssued, l.total)})`,
  );

  return `📍 <b>По точкам — Ставрополь</b>\n\n${lines.join('\n')}`;
}

function formatPromoStats(stats: PromoTypeStat[], forecast?: PromoForecast): string {
  if (stats.length === 0) {
    return '🎟 <b>Промокоды — Ставрополь</b>\n\nПромокоды не найдены.';
  }

  const ICONS: Record<string, string> = {
    'Картошка фри': '🍟',
    'Соус': '🥫',
    'Ингредиент': '🧀',
  };

  const totalRemaining = stats.reduce((sum, s) => sum + s.remaining, 0);
  const totalIssued = stats.reduce((sum, s) => sum + s.issued, 0);

  const lines = stats.map((s) => {
    const icon = ICONS[s.typeName] ?? '🎁';
    return `${icon} ${s.typeName}: <b>${s.remaining}</b> шт.`;
  });

  let forecastLine = '';
  if (forecast) {
    if (forecast.avgPerDay === 0) {
      forecastLine = '\n📈 Темп: нет выдач за 7 дней';
    } else if (forecast.daysLeft === -1) {
      forecastLine = `\n📈 Темп: ~${forecast.avgPerDay}/день`;
    } else {
      const emoji = forecast.daysLeft <= 3 ? '🚨' : forecast.daysLeft <= 7 ? '⚠️' : '📈';
      forecastLine = `\n${emoji} Темп: ~${forecast.avgPerDay}/день → хватит ~${forecast.daysLeft} дн.`;
    }
  }

  const warn = totalRemaining < 20 && totalRemaining > 0
    ? `\n\n⚠️ <b>Критически мало промокодов!</b> Загрузи новые.`
    : totalRemaining === 0 ? `\n\n🚨 <b>Промокоды закончились!</b>`
    : '';

  return (
    `🎟 <b>Промокоды — Ставрополь</b>\n` +
    `━━━━━━━━━━━━━━━━━━━━━\n` +
    lines.join('\n') +
    `\n──────────────────────\n` +
    `Доступно: <b>${totalRemaining}</b> | Выдано: ${totalIssued}` +
    forecastLine +
    warn
  );
}

function formatBloggerStats(stats: BloggerStat[]): string {
  if (stats.length === 0) {
    return '👤 <b>Блогеры — Ставрополь</b>\n\nПереходов от блогеров пока нет.\n\nОтправляй ссылки вида:\n<code>https://t.me/dodocodes_bot?start=ИМЯ</code>';
  }

  const lines = stats.map(s =>
    `👤 <b>${s.sourceRef}</b>: ${s.total} перешли → ${s.promoIssued} промо (${pct(s.promoIssued, s.total)})`,
  );

  const totalVisits = stats.reduce((sum, s) => sum + s.total, 0);
  const totalPromos = stats.reduce((sum, s) => sum + s.promoIssued, 0);

  return (
    `👤 <b>Блогеры — Ставрополь</b>\n` +
    `━━━━━━━━━━━━━━━━━━━━━\n` +
    lines.join('\n') +
    `\n──────────────────────\n` +
    `Итого: ${totalVisits} переходов → ${totalPromos} промо (${pct(totalPromos, totalVisits)})`
  );
}

function formatUploadResult(r: UploadResult): string {
  let dupLine = '';
  if (r.duplicates > 0) {
    const shown = r.duplicateCodes.slice(0, 10);
    const codeList = shown.map(c => `<code>${c}</code>`).join(', ');
    const more = r.duplicates > 10 ? ` и ещё ${r.duplicates - 10}` : '';
    dupLine = `⚠️ Уже в базе (${r.duplicates} шт.): ${codeList}${more}\n`;
  }
  return (
    `✅ Загружено: <b>${r.inserted}</b> промокодов\n` +
    dupLine +
    (r.errors > 0 ? `❌ Ошибок: ${r.errors}\n` : '') +
    `\nИтого доступно: <b>${r.totalAvailable}</b> шт.`
  );
}

// ============================================
// /admin — точка входа, показать клавиатуру
// ============================================

adminRouter.command('admin', adminOnly(), async (ctx) => {
  await ctx.reply('🔧 <b>Панель администратора</b>', {
    parse_mode: 'HTML',
    reply_markup: adminReplyKeyboard,
  });

  try {
    const [stats, buttons] = await Promise.all([
      getGeneralStats('stavropol'),
      getButtonStats(),
    ]);
    await ctx.reply(formatGeneralStats(stats), { parse_mode: 'HTML' });
    await ctx.reply(formatButtonStats(buttons), { parse_mode: 'HTML' });
    logAdminAction(ctx.from!.id, 'view_stats', {}).catch(() => null);
  } catch (err) {
    logger.error({ err }, 'Ошибка при загрузке статистики');
    await ctx.reply('⚠️ Не удалось загрузить статистику.');
  }
});

// ============================================
// Reply Keyboard: 📊 Статистика
// ============================================

adminRouter.hears('📊 Статистика', adminOnly(), async (ctx) => {
  try {
    const [stats, buttons] = await Promise.all([
      getGeneralStats('stavropol'),
      getButtonStats(),
    ]);
    await ctx.reply(formatGeneralStats(stats), {
      parse_mode: 'HTML',
      reply_markup: adminStatsInline,
    });
    await ctx.reply(formatButtonStats(buttons), { parse_mode: 'HTML' });
  } catch (err) {
    logger.error({ err }, 'Ошибка статистики');
    await ctx.reply('⚠️ Ошибка при загрузке статистики.');
  }
});

// ============================================
// Reply Keyboard: 🎟 Промокоды
// ============================================

adminRouter.hears('🎟 Промокоды', adminOnly(), async (ctx) => {
  try {
    const promo = await getPromoRemaining('stavropol');
    const totalRemaining = promo.reduce((s, p) => s + p.remaining, 0);
    const forecast = await getPromoForecast('stavropol', totalRemaining);
    await ctx.reply(formatPromoStats(promo, forecast), {
      parse_mode: 'HTML',
      reply_markup: adminUploadInline,
    });
  } catch (err) {
    logger.error({ err }, 'Ошибка промо-статистики');
    await ctx.reply('⚠️ Ошибка при загрузке промокодов.');
  }
});

// ============================================
// Reply Keyboard: 📍 По точкам
// ============================================

adminRouter.hears('📍 По точкам', adminOnly(), async (ctx) => {
  try {
    const locs = await getLocationStats('stavropol');
    await ctx.reply(formatLocationStats(locs), { parse_mode: 'HTML' });
  } catch (err) {
    logger.error({ err }, 'Ошибка статистики по точкам');
    await ctx.reply('⚠️ Ошибка при загрузке статистики по точкам.');
  }
});

// ============================================
// Reply Keyboard: 👤 Блогеры
// ============================================

adminRouter.hears('👤 Блогеры', adminOnly(), async (ctx) => {
  try {
    const stats = await getBloggerStats();
    await ctx.reply(formatBloggerStats(stats), { parse_mode: 'HTML' });
  } catch (err) {
    logger.error({ err }, 'Ошибка статистики блогеров');
    await ctx.reply('⚠️ Ошибка при загрузке статистики блогеров.');
  }
});

// ============================================
// Reply Keyboard: 📤 Экспорт CSV
// ============================================

adminRouter.hears('📤 Экспорт CSV', adminOnly(), async (ctx) => {
  try {
    await ctx.reply('⏳ Генерирую файл...');
    const csv = await exportUsersCsv('stavropol');
    const date = new Date().toISOString().split('T')[0];
    await ctx.replyWithDocument(
      new InputFile(Buffer.from(csv, 'utf-8'), `users_stavropol_${date}.csv`),
      { caption: `📊 Пользователи Ставрополь — ${date}` },
    );
    logAdminAction(ctx.from!.id, 'export_csv', { city: 'stavropol' }).catch(() => null);
  } catch (err) {
    logger.error({ err }, 'Ошибка экспорта CSV');
    await ctx.reply('⚠️ Ошибка при генерации файла.');
  }
});

// ============================================
// Reply Keyboard: ⬆️ Загрузить коды
// ============================================

adminRouter.hears('⬆️ Загрузить коды', adminOnly(), async (ctx) => {
  uploadPending.set(ctx.from!.id, 'stavropol');
  await ctx.reply(
    '📤 <b>Загрузка промокодов</b>\n\n' +
    'Отправь список промокодов — каждый код на новой строке:\n' +
    '<code>DODO-001\nDODO-002\nDODO-003</code>\n\n' +
    'Или прикрепи <b>CSV-файл</b> в формате: <code>КОД;ТИП</code>\n\n' +
    'Максимум 1000 кодов за раз.',
    { parse_mode: 'HTML' },
  );
});

// ============================================
// Reply Keyboard: 📣 Рассылка
// ============================================

adminRouter.hears('📣 Рассылка', adminOnly(), async (ctx) => {
  try {
    const count = await countEligibleUsers();
    broadcastPending.add(ctx.from!.id);
    await ctx.reply(
      `📣 <b>Новая рассылка</b>\n\n` +
      `Получателей: <b>${count} чел.</b>\n\n` +
      `Отправь сообщение для рассылки.\n` +
      `Можно прикрепить фото с подписью.\n\n` +
      `<i>Для отмены нажми любую кнопку меню.</i>`,
      { parse_mode: 'HTML' },
    );
  } catch (err) {
    logger.error({ err }, 'Ошибка запуска рассылки');
    await ctx.reply('⚠️ Ошибка.');
  }
});

// ============================================
// Inline: broadcast_confirm — разослать всем
// ============================================

adminRouter.callbackQuery('broadcast_confirm', adminOnly(), async (ctx) => {
  await ctx.answerCallbackQuery();
  const adminId = ctx.from!.id;
  const draft = broadcastDrafts.get(adminId);
  if (!draft) {
    await ctx.reply('⚠️ Черновик не найден. Начни заново: 📣 Рассылка');
    return;
  }
  broadcastDrafts.delete(adminId);

  const userIds = await getEligibleUserIds();
  const total = userIds.length;

  const progressMsg = await ctx.reply(`⏳ Рассылка запущена... 0 / ${total}`, { parse_mode: 'HTML' });

  const result = await sendBroadcast(ctx.api, draft, userIds, async (sent) => {
    try {
      await ctx.api.editMessageText(
        ctx.chat!.id,
        progressMsg.message_id,
        `⏳ Рассылка... ${sent} / ${total}`,
      );
    } catch { /* ignore */ }
  });

  await saveBroadcast(draft, adminId, result);
  logAdminAction(adminId, 'broadcast', { totalSent: result.totalSent, totalFailed: result.totalFailed }).catch(() => null);

  try {
    await ctx.api.editMessageText(
      ctx.chat!.id,
      progressMsg.message_id,
      `✅ <b>Рассылка завершена!</b>\n\nОтправлено: <b>${result.totalSent}</b>\nНе дошло: ${result.totalFailed}`,
      { parse_mode: 'HTML' },
    );
  } catch {
    await ctx.reply(`✅ Готово! Отправлено: ${result.totalSent} / не дошло: ${result.totalFailed}`);
  }
});

// ============================================
// Inline: broadcast_cancel
// ============================================

adminRouter.callbackQuery('broadcast_cancel', adminOnly(), async (ctx) => {
  await ctx.answerCallbackQuery({ text: 'Рассылка отменена.' });
  broadcastDrafts.delete(ctx.from!.id);
  try {
    await ctx.editMessageReplyMarkup({ reply_markup: undefined });
  } catch { /* ignore */ }
  await ctx.reply('❌ Рассылка отменена.', { reply_markup: adminReplyKeyboard });
});

// ============================================
// message:photo — черновик рассылки с фото
// ============================================

adminRouter.on('message:photo', async (ctx, next) => {
  if (!isAdmin(ctx.from?.id ?? 0)) return next();
  if (!broadcastPending.has(ctx.from!.id)) return next();
  broadcastPending.delete(ctx.from!.id);

  const adminId = ctx.from!.id;
  const photos = ctx.message.photo;
  const largest = photos[photos.length - 1];
  const draft: BroadcastDraft = {
    text: ctx.message.caption ?? '',
    photoFileId: largest.file_id,
  };
  broadcastDrafts.set(adminId, draft);

  const count = await countEligibleUsers();

  await ctx.reply('👁 <b>Превью рассылки:</b>', { parse_mode: 'HTML' });
  await ctx.api.sendPhoto(adminId, draft.photoFileId!, {
    caption: draft.text || undefined,
    parse_mode: 'HTML',
    reply_markup: broadcastConfirmKeyboard(count),
  });
});

// ============================================
// Inline: статистика за период (заглушка — Phase 3)
// ============================================

adminRouter.callbackQuery(/^admin_stats_(\d+)d$/, adminOnly(), async (ctx) => {
  const days = parseInt(ctx.match[1] ?? '7');
  await ctx.answerCallbackQuery({ text: `📈 Статистика за ${days} дней — скоро!` });
});

// ============================================
// Inline: начать загрузку кодов
// ============================================

adminRouter.callbackQuery('admin_upload_start', adminOnly(), async (ctx) => {
  await ctx.answerCallbackQuery();
  uploadPending.set(ctx.from!.id, 'stavropol');
  await ctx.reply(
    '📤 Отправь список промокодов (каждый на новой строке) или CSV-файл.',
    { parse_mode: 'HTML' },
  );
});

// ============================================
// Обработчик текста — загрузка кодов текстом
// ============================================

adminRouter.on('message:text', async (ctx, next) => {
  if (!isAdmin(ctx.from?.id ?? 0)) return next();

  // Черновик рассылки (текст без фото)
  if (broadcastPending.has(ctx.from!.id)) {
    broadcastPending.delete(ctx.from!.id);
    const adminId = ctx.from!.id;
    const draft: BroadcastDraft = { text: ctx.message.text };
    broadcastDrafts.set(adminId, draft);

    const count = await countEligibleUsers();
    await ctx.reply('👁 <b>Превью рассылки:</b>', { parse_mode: 'HTML' });
    await ctx.api.sendMessage(adminId, draft.text, {
      parse_mode: 'HTML',
      reply_markup: broadcastConfirmKeyboard(count),
    });
    return;
  }

  const citySlug = uploadPending.get(ctx.from!.id);
  if (!citySlug) return next();

  uploadPending.delete(ctx.from!.id);

  try {
    const result = await uploadPromoCodes(ctx.message.text, citySlug, ctx.from!.id);
    await ctx.reply(formatUploadResult(result), { parse_mode: 'HTML' });
    logAdminAction(ctx.from!.id, 'upload_codes', { ...result, city: citySlug }).catch(() => null);
  } catch (err) {
    logger.error({ err }, 'Ошибка загрузки промокодов');
    await ctx.reply(`⚠️ Ошибка: ${err instanceof Error ? err.message : 'неизвестная ошибка'}`);
  }
});

// ============================================
// Обработчик документа — загрузка CSV-файла
// ============================================

adminRouter.on('message:document', async (ctx, next) => {
  if (!isAdmin(ctx.from?.id ?? 0)) return next(); // Не-админы: пропустить дальше по цепочке
  const citySlug = uploadPending.get(ctx.from!.id);
  if (!citySlug) return next();

  uploadPending.delete(ctx.from!.id);

  try {
    const file = await ctx.getFile();
    if (!file.file_path) {
      await ctx.reply('⚠️ Не удалось получить файл.');
      return;
    }

    const url = `https://api.telegram.org/file/bot${(await import('../../config/index.js')).config.BOT_TOKEN}/${file.file_path}`;
    const response = await fetch(url);
    const text = await response.text();

    const result = await uploadPromoCodes(text, citySlug, ctx.from!.id);
    await ctx.reply(formatUploadResult(result), { parse_mode: 'HTML' });
    logAdminAction(ctx.from!.id, 'upload_codes_csv', { ...result, city: citySlug }).catch(() => null);
  } catch (err) {
    logger.error({ err }, 'Ошибка загрузки CSV-файла');
    await ctx.reply(`⚠️ Ошибка при чтении файла: ${err instanceof Error ? err.message : 'неизвестная ошибка'}`);
  }
});
