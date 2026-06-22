import cron from 'node-cron';
import type { Api } from 'grammy';
import { config } from '../config/index.js';
import { logger } from '../utils/logger.js';

export function startCron(api: Api): void {
  // Каждую пятницу в 10:00 МСК (07:00 UTC)
  cron.schedule('0 7 * * 5', async () => {
    logger.info('Cron: пятничное напоминание о рассылке');
    for (const adminId of config.ADMIN_IDS) {
      try {
        await api.sendMessage(
          adminId,
          '🗓 <b>Пятница!</b> Не забудь про рассылку.\n\nНажми /admin → 📣 Рассылка и отправь сообщение подписчикам.',
          { parse_mode: 'HTML' },
        );
      } catch (err) {
        logger.error({ err, adminId }, 'Ошибка пятничного напоминания');
      }
    }
  }, { timezone: 'UTC' });

  logger.info('Cron запущен: пятничное напоминание в 10:00 МСК');
}
