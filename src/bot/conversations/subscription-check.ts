import { Conversation } from '@grammyjs/conversations';
import type { MyContext } from '../context.js';
import {
  checkTelegramSubscription,
  logSubscriptionCheck,
} from '../../services/subscription-checker.js';
import {
  updateSubscriptionStatus,
  getUserByTelegramId,
} from '../../services/user.js';
import { issuePromoCode } from '../../services/promo-code.js';
import { getCityBySlug } from '../../config/channels.js';
import { checkTgKeyboard, retryTgKeyboard, promoIssuedKeyboard } from '../keyboards/index.js';
import { logger } from '../../utils/logger.js';

// OC = outside context, C = inside context (оба MyContext в нашем случае)
type MyConversation = Conversation<MyContext, MyContext>;

// ============================================
// ТЕКСТЫ СООБЩЕНИЙ
// ============================================

const TG_NOT_SUBSCRIBED =
  `📢 Подпишись на наш Telegram-канал — и получи промокод!\n\n` +
  `Нажми кнопку ниже, чтобы перейти в канал и подписаться. ` +
  `После этого вернись сюда и нажми «Я подписался».`;

const TG_SUBSCRIBED = '✅ Отлично! Ты подписан на наш Telegram-канал.';

const TG_STILL_NOT_SUBSCRIBED =
  '❌ Пока не вижу подписки. Убедись, что ты подписался, и попробуй ещё раз.';

function promoIssuedText(code: string, typeName: string): string {
  return (
    `🎉 <b>Поздравляем!</b> Ты получил промокод:\n\n` +
    `🎁 <code>${code}</code>\n` +
    `📦 ${typeName}\n\n` +
    `Покажи этот промокод на кассе в любой Додо Пицца Ставрополя.\n` +
    `Промокод действует один раз. Нажми на код, чтобы скопировать.`
  );
}

const NO_CODES_TEXT =
  '😔 К сожалению, промокоды на данный момент закончились.\n' +
  'Свяжитесь с администратором — <b>@faramir_ai</b>.';

// ============================================
// CONVERSATION: subscriptionCheck
// ============================================

/**
 * Пошаговый диалог проверки подписок.
 * Фаза 1: только Telegram → выдача промокода.
 */
export async function subscriptionCheck(
  conversation: MyConversation,
  ctx: MyContext,
): Promise<void> {
  const telegramId = ctx.from?.id;
  if (!telegramId) return;

  // Получаем городской конфиг (Фаза 1 — всегда Ставрополь)
  const cityConfig = await conversation.external(() => getCityBySlug('stavropol'));

  if (!cityConfig) {
    await ctx.reply('⚠️ Конфигурация города не найдена. Обратитесь к администратору.');
    return;
  }

  const channelId = cityConfig.telegramChannelId;
  const channelUrl = cityConfig.telegramChannelUrl ?? `https://t.me/${channelId.replace('@', '')}`;

  // =====================
  // ШАГ 1: TELEGRAM
  // =====================

  let tgSubscribed = await conversation.external(() =>
    checkTelegramSubscription(ctx.api, telegramId, channelId),
  );

  if (!tgSubscribed) {
    // Отправляем инструкцию с кнопкой-ссылкой на канал
    await ctx.reply(TG_NOT_SUBSCRIBED, {
      reply_markup: checkTgKeyboard(channelUrl),
    });

    // Ждём нажатия "Я подписался" — повторяем до успешной проверки
    while (!tgSubscribed) {
      const callbackCtx = await conversation.waitForCallbackQuery('check_tg');
      await callbackCtx.answerCallbackQuery();

      tgSubscribed = await conversation.external(() =>
        checkTelegramSubscription(ctx.api, telegramId, channelId),
      );

      if (tgSubscribed) {
        await callbackCtx.editMessageText(TG_SUBSCRIBED);
      } else {
        await callbackCtx.editMessageText(TG_STILL_NOT_SUBSCRIBED, {
          reply_markup: retryTgKeyboard(channelUrl),
        });
      }
    }
  } else {
    await ctx.reply(TG_SUBSCRIBED);
  }

  // =====================
  // ЗАПИСЬ В БД + ВЫДАЧА ПРОМОКОДА
  // =====================

  const user = await conversation.external(() => getUserByTelegramId(telegramId));
  if (!user) {
    await ctx.reply('⚠️ Не удалось найти твой аккаунт. Попробуй начать снова — /start');
    return;
  }

  // Фиксируем подписку в БД
  await conversation.external(() =>
    Promise.all([
      updateSubscriptionStatus(telegramId, { telegramSubscribed: true }),
      logSubscriptionCheck(user.id, 'telegram', true, 'api_auto'),
    ]),
  );
  logger.info({ telegramId }, 'Telegram подписка подтверждена');

  // Выдаём промокод
  const promoResult = await conversation.external(() =>
    issuePromoCode(user.id, 'stavropol'),
  );

  if (promoResult.success) {
    await ctx.reply(promoIssuedText(promoResult.code, promoResult.typeName), {
      parse_mode: 'HTML',
      reply_markup: promoIssuedKeyboard(),
    });
  } else {
    await ctx.reply(NO_CODES_TEXT, { parse_mode: 'HTML' });
  }
}
