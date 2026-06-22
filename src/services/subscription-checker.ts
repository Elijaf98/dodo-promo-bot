import { type Api } from 'grammy';
import { db } from '../db/connection.js';
import { subscriptionChecks } from '../db/schema.js';
import { logger } from '../utils/logger.js';

/**
 * Проверить подписку пользователя на Telegram-канал.
 * Бот должен быть администратором канала.
 *
 * @param api - grammY Api (ctx.api или bot.api)
 * @param telegramUserId - Telegram user ID
 * @param channelId - ID или username канала (@dodo_stavropol или -100...)
 * @returns true если подписан, false если нет
 */
export async function checkTelegramSubscription(
  api: Api,
  telegramUserId: number,
  channelId: string,
): Promise<boolean> {
  try {
    const member = await api.getChatMember(channelId, telegramUserId);
    const subscribedStatuses = ['creator', 'administrator', 'member', 'restricted'] as const;
    return subscribedStatuses.includes(member.status as (typeof subscribedStatuses)[number]);
  } catch (error) {
    logger.error(
      { telegramUserId, channelId, error },
      'Ошибка getChatMember (бот не в канале или нет прав)',
    );
    return false;
  }
}

/**
 * Записать результат проверки подписки в лог.
 */
export async function logSubscriptionCheck(
  userId: number,
  platform: 'telegram' | 'vk' | 'max',
  isSubscribed: boolean,
  checkMethod: 'api_auto' | 'oauth' | 'trust_button',
): Promise<void> {
  await db.insert(subscriptionChecks).values({
    userId,
    platform,
    isSubscribed,
    checkMethod,
  });
}

// ============================================
// VK — заглушка (Фаза 2)
// ============================================

/**
 * Проверить подписку пользователя на группу ВКонтакте.
 * @returns null — проверка VK не реализована в Фазе 1
 * TODO Phase 2: реальная проверка через groups.isMember API
 */
export async function checkVkSubscription(
  _vkId: number,
  _groupId: number,
): Promise<boolean | null> {
  // TODO Phase 2:
  // const response = await fetch(
  //   `https://api.vk.com/method/groups.isMember?group_id=${_groupId}&user_id=${_vkId}&v=5.199&access_token=${VK_SERVICE_KEY}`
  // );
  // const data = await response.json() as { response: number };
  // return data.response === 1;
  return null;
}

// ============================================
// MAX — заглушка (Фаза 2)
// ============================================

/**
 * Проверить подписку пользователя на канал MAX.
 * @returns null — проверка на доверии (MVP), реальная API в Фазе 2
 * TODO Phase 2: реальная проверка через MAX Bot API
 */
export async function checkMaxSubscription(
  _maxUserId: number | null,
): Promise<boolean | null> {
  // TODO Phase 2:
  // if (!_maxUserId) return null;
  // const response = await fetch(`${MAX_API}/chats/${MAX_CHANNEL_ID}/members`, {
  //   headers: { Authorization: MAX_BOT_TOKEN }
  // });
  return null;
}
