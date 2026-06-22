import { InlineKeyboard, Keyboard } from 'grammy';

/**
 * Кнопка "Начать" — запускает flow проверки подписок
 */
export const startFlowKeyboard = new InlineKeyboard().text('🚀 Начать', 'start_flow');

/**
 * Кнопки для проверки подписки на Telegram-канал.
 * URL-кнопка открывает канал прямо в Telegram, callback — проверяет подписку.
 */
export function checkTgKeyboard(channelUrl: string): InlineKeyboard {
  return new InlineKeyboard()
    .url('📢 Перейти в Telegram-канал', channelUrl)
    .row()
    .text('✅ Я подписался — проверить', 'check_tg');
}

/**
 * Кнопки повторной проверки — после неуспешной попытки.
 */
export function retryTgKeyboard(channelUrl: string): InlineKeyboard {
  return new InlineKeyboard()
    .url('📢 Перейти в Telegram-канал', channelUrl)
    .row()
    .text('🔄 Проверить ещё раз', 'check_tg');
}

/**
 * Кнопка "Адреса пиццерий"
 */
export const addressesKeyboard = new InlineKeyboard().text('📍 Адреса пиццерий', 'show_addresses');

/**
 * Кнопки для выданного промокода.
 * notifEnabled — текущий статус подписки на рассылки пользователя.
 */
export function promoIssuedKeyboard(notifEnabled = true): InlineKeyboard {
  return new InlineKeyboard()
    .text('📍 Адреса пиццерий', 'show_addresses')
    .row()
    .text('📋 Скопировать промокод', 'copy_promo')
    .row()
    .text(
      notifEnabled ? '🔕 Отписаться от рассылок' : '🔔 Подписаться на рассылки',
      'toggle_notifications',
    );
}

// ============================================
// АДМИН-КЛАВИАТУРЫ
// ============================================

/**
 * Reply Keyboard для админов — постоянные кнопки под полем ввода.
 * Показывается только пользователям из ADMIN_IDS.
 */
export const adminReplyKeyboard = new Keyboard()
  .text('📊 Статистика').text('🎟 Промокоды')
  .row()
  .text('📍 По точкам').text('👤 Блогеры')
  .row()
  .text('📣 Рассылка').text('📤 Экспорт CSV')
  .row()
  .text('⬆️ Загрузить коды')
  .resized()
  .persistent();

export function broadcastConfirmKeyboard(count: number): InlineKeyboard {
  return new InlineKeyboard()
    .text(`✅ Разослать всем (${count} чел.)`, 'broadcast_confirm')
    .row()
    .text('❌ Отменить', 'broadcast_cancel');
}

/**
 * Inline под экраном статистики — кнопки за период
 */
export const adminStatsInline = new InlineKeyboard()
  .text('📈 7 дней', 'admin_stats_7d')
  .text('📈 30 дней', 'admin_stats_30d');

/**
 * Inline под экраном промокодов — кнопка загрузки
 */
export const adminUploadInline = new InlineKeyboard()
  .text('⬆️ Загрузить промокоды', 'admin_upload_start');
