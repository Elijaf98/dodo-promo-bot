import { Composer } from 'grammy';
import { eq } from 'drizzle-orm';
import { db } from '../../db/connection.js';
import { promoCodes, promoTypes, locations, cities } from '../../db/schema.js';
import type { MyContext } from '../context.js';
import { upsertUser, resolveLocation, getUserByTelegramId, updateSubscriptionStatus, toggleNotifications } from '../../services/user.js';
import { checkTelegramSubscription, logSubscriptionCheck } from '../../services/subscription-checker.js';
import { issuePromoCode, countRemainingCodes } from '../../services/promo-code.js';
import { notifyAdminsLowStock, trackEvent } from '../../services/analytics.js';
import { getCityBySlug } from '../../config/channels.js';
import { startFlowKeyboard, addressesKeyboard, checkTgKeyboard, retryTgKeyboard, promoIssuedKeyboard } from '../keyboards/index.js';
import { startRateLimit, callbackRateLimit } from '../middleware/rate-limit.js';
import { logger } from '../../utils/logger.js';

export const startRouter = new Composer<MyContext>();

// ============================================
// ТЕКСТЫ
// ============================================

const TG_NOT_SUBSCRIBED =
  `📢 Подпишись на наш Telegram-канал — и получи промокод!\n\n` +
  `Нажми кнопку ниже, чтобы перейти в канал и подписаться. ` +
  `После этого вернись сюда и нажми «Я подписался».`;

const TG_STILL_NOT_SUBSCRIBED =
  `❌ Пока не вижу подписки.\n\n` +
  `Убедись, что ты подписался на канал, и нажми «Проверить ещё раз».`;

const NO_CODES_TEXT =
  `😔 К сожалению, промокоды на данный момент закончились.\n` +
  `Свяжитесь с администратором — <b>@erneste_parcifany</b>.`;

function promoIssuedText(code: string, typeName: string, typeDescription?: string | null): string {
  const condLine = typeDescription ? `ℹ️ ${typeDescription}\n\n` : '\n';
  return (
    `🎉 <b>Поздравляем!</b> Ты получил промокод:\n\n` +
    `🎁 <code>${code}</code>\n` +
    `📦 ${typeName}\n\n` +
    condLine +
    `Покажи этот промокод на кассе в любой Додо Пицца Ставрополя.\n` +
    `Промокод действует один раз. Нажми на код, чтобы скопировать.`
  );
}

// ============================================
// /start — точка входа
// ============================================

startRouter.command('start', startRateLimit(), async (ctx) => {
  if (!ctx.from) return;
  const telegramId = ctx.from.id;

  const locationSlug = ctx.match?.trim() ?? '';

  // Разрешаем location из deep link
  const location = locationSlug ? await resolveLocation(locationSlug) : null;

  if (locationSlug && !location) {
    logger.warn({ locationSlug, telegramId }, 'Неизвестный slug в deep link');
  }

  // Upsert пользователя в БД
  const user = await upsertUser({
    telegramId,
    firstName: ctx.from.first_name,
    lastName: ctx.from.last_name,
    username: ctx.from.username,
    sourceLocationId: location?.id,
    sourceRef: locationSlug || undefined, // сохраняем raw slug (flyer, blg_ivanov, stav_01 и т.д.)
  });

  logger.info({ telegramId, locationSlug, locationId: location?.id }, '/start');
  trackEvent(telegramId, 'start').catch(() => null);

  // ── Повторный визит: промокод уже выдан ──
  if (user.promoIssued) {
    const promo = await getIssuedPromo(user.id);
    const condLine = promo?.typeDescription ? `\nℹ️ ${promo.typeDescription}` : '';
    const promoText = promo
      ? `🎁 <code>${promo.code}</code>\n📦 ${promo.typeName}${condLine}`
      : '_(промокод не найден, обратитесь к администратору)_';

    await ctx.reply(
      `🎉 Ты уже участвовал в акции!\n\n` +
        `Твой промокод:\n${promoText}\n\n` +
        `Покажи его на кассе в любой Додо Пицца Ставрополя.`,
      {
        parse_mode: 'HTML',
        reply_markup: promoIssuedKeyboard(user.notificationEnabled ?? true),
      },
    );
    return;
  }

  // ── Новый пользователь / не завершивший flow ──
  const firstName = ctx.from.first_name;
  const welcomeText =
    `🍕 Привет, ${firstName}! Это бот Додо Пицца Ставрополь.\n\n` +
    `Подпишись на наш Telegram-канал — и получи промокод в подарок! Это займёт меньше минуты.\n\n` +
    `Нажми кнопку ниже, чтобы начать.`;

  await ctx.reply(welcomeText, {
    reply_markup: startFlowKeyboard,
  });
});

// ============================================
// Общая логика проверки подписки + выдача промокода
// Вызывается из start_flow и check_tg — stateless, без conversations
// isRetry=true → показываем "❌ Пока не вижу" вместо первичной инструкции
// ============================================

async function handleSubscriptionFlow(ctx: MyContext, isRetry = false): Promise<void> {
  if (!ctx.from) return;
  const telegramId = ctx.from.id;

  const cityConfig = getCityBySlug('stavropol');
  if (!cityConfig) {
    await ctx.reply('⚠️ Конфигурация города не найдена. Обратитесь к администратору.');
    return;
  }

  const channelId = cityConfig.telegramChannelId;
  const channelUrl =
    cityConfig.telegramChannelUrl ?? `https://t.me/${channelId.replace('@', '')}`;

  // Проверяем подписку на TG-канал
  const isSubscribed = await checkTelegramSubscription(ctx.api, telegramId, channelId);

  if (!isSubscribed) {
    const notSubText = isRetry ? TG_STILL_NOT_SUBSCRIBED : TG_NOT_SUBSCRIBED;
    const notSubKeyboard = isRetry ? retryTgKeyboard(channelUrl) : checkTgKeyboard(channelUrl);
    try {
      await ctx.editMessageText(notSubText, { reply_markup: notSubKeyboard });
    } catch {
      await ctx.reply(notSubText, { reply_markup: notSubKeyboard });
    }
    return;
  }

  // Подписан — получаем пользователя из БД
  const user = await getUserByTelegramId(telegramId);
  if (!user) {
    await ctx.reply('⚠️ Не удалось найти аккаунт. Нажми /start заново.');
    return;
  }

  // Промокод уже выдавался
  if (user.promoIssued) {
    const promo = await getIssuedPromo(user.id);
    const text = promo
      ? `🎉 Ты уже получил промокод:\n\n<code>${promo.code}</code>\n📦 ${promo.typeName}\n\nПокажи его на кассе!`
      : '🎉 Ты уже участвовал в акции. Промокод не найден — обратись к администратору @faramir_ai';
    const kb = promoIssuedKeyboard(user.notificationEnabled ?? true);
    try {
      await ctx.editMessageText(text, { parse_mode: 'HTML', reply_markup: kb });
    } catch {
      await ctx.reply(text, { parse_mode: 'HTML', reply_markup: kb });
    }
    return;
  }

  // Фиксируем подписку в БД
  await Promise.all([
    updateSubscriptionStatus(telegramId, { telegramSubscribed: true }),
    logSubscriptionCheck(user.id, 'telegram', true, 'api_auto'),
  ]);
  logger.info({ telegramId }, 'Telegram подписка подтверждена');

  // Выдаём промокод
  const promoResult = await issuePromoCode(user.id, 'stavropol');

  const replyText = promoResult.success
    ? promoIssuedText(promoResult.code, promoResult.typeName, promoResult.typeDescription)
    : NO_CODES_TEXT;

  const replyMarkup = promoResult.success
    ? promoIssuedKeyboard(user.notificationEnabled ?? true)
    : undefined;

  try {
    await ctx.editMessageText(replyText, { parse_mode: 'HTML', reply_markup: replyMarkup });
  } catch {
    await ctx.reply(replyText, { parse_mode: 'HTML', reply_markup: replyMarkup });
  }

  // Алерт админам если промокодов мало (fire-and-forget, не блокируем ответ)
  if (promoResult.success) {
    countRemainingCodes('stavropol')
      .then((remaining) => {
        if (remaining < 20) {
          notifyAdminsLowStock(ctx.api, 'stavropol', remaining).catch(() => null);
        }
      })
      .catch(() => null);
  }
}

// ============================================
// Callback: start_flow — начало flow
// ============================================

startRouter.callbackQuery('start_flow', callbackRateLimit(), async (ctx) => {
  await ctx.answerCallbackQuery();
  if (ctx.from) trackEvent(ctx.from.id, 'start_flow').catch(() => null);
  await handleSubscriptionFlow(ctx);
});

// ============================================
// Callback: check_tg — проверка подписки (stateless, выжывает рестарты)
// ============================================

startRouter.callbackQuery('check_tg', callbackRateLimit(), async (ctx) => {
  await ctx.answerCallbackQuery();
  if (ctx.from) trackEvent(ctx.from.id, 'check_tg').catch(() => null);
  await handleSubscriptionFlow(ctx, true);
});

// ============================================
// Callback: show_addresses — адреса пиццерий из БД
// ============================================

startRouter.callbackQuery('show_addresses', async (ctx) => {
  await ctx.answerCallbackQuery();
  if (ctx.from) trackEvent(ctx.from.id, 'show_addresses').catch(() => null);

  const locs = await db
    .select({ name: locations.name, address: locations.address })
    .from(locations)
    .innerJoin(cities, eq(locations.cityId, cities.id))
    .where(eq(cities.slug, 'stavropol'))
    .orderBy(locations.id);

  if (locs.length === 0 || locs.every(l => !l.address)) {
    await ctx.reply('📍 Адреса пиццерий Додо в Ставрополе скоро появятся здесь!');
    return;
  }

  const lines = locs.map(l => `🏪 ${l.name}${l.address ? `\n    ${l.address}` : ''}`);
  await ctx.reply(
    `📍 <b>Додо Пицца в Ставрополе:</b>\n\n${lines.join('\n\n')}`,
    { parse_mode: 'HTML' },
  );
});

// ============================================
// Callback: toggle_notifications — отписка/подписка на рассылки
// ============================================

startRouter.callbackQuery('toggle_notifications', async (ctx) => {
  if (!ctx.from) return;
  trackEvent(ctx.from.id, 'toggle_notifications').catch(() => null);

  try {
    const newValue = await toggleNotifications(ctx.from.id);

    await ctx.answerCallbackQuery({
      text: newValue
        ? '🔔 Ты снова подписан на рассылки!'
        : '🔕 Ты отписан от рекламных рассылок.',
      show_alert: true,
    });

    // Обновляем кнопки в сообщении
    await ctx.editMessageReplyMarkup({
      reply_markup: promoIssuedKeyboard(newValue),
    });
  } catch {
    await ctx.answerCallbackQuery({ text: '⚠️ Не удалось изменить настройки.' });
  }
});

// ============================================
// Callback: copy_promo — повторно показать промокод для копирования
// ============================================

startRouter.callbackQuery('copy_promo', async (ctx) => {
  await ctx.answerCallbackQuery();
  if (!ctx.from) return;
  trackEvent(ctx.from.id, 'copy_promo').catch(() => null);

  const user = await getUserByTelegramId(ctx.from.id);
  if (!user) return;

  const promo = await getIssuedPromo(user.id);
  if (!promo) {
    await ctx.reply('❌ Промокод не найден. Обратитесь к администратору — @faramir_ai');
    return;
  }

  await ctx.reply(
    `📋 Твой промокод:\n\n<code>${promo.code}</code>\n\nНажми на код, чтобы скопировать, и покажи на кассе!`,
    { parse_mode: 'HTML' },
  );
});

// ============================================
// Утилита: получить выданный промокод пользователя
// ============================================

interface IssuedPromo {
  code: string;
  typeName: string;
  typeDescription: string | null;
}

async function getIssuedPromo(userId: number): Promise<IssuedPromo | null> {
  try {
    const [result] = await db
      .select({
        code: promoCodes.code,
        typeName: promoTypes.name,
        typeDescription: promoTypes.description,
      })
      .from(promoCodes)
      .innerJoin(promoTypes, eq(promoCodes.promoTypeId, promoTypes.id))
      .where(eq(promoCodes.usedByUserId, userId))
      .limit(1);

    return result ?? null;
  } catch {
    return null;
  }
}
