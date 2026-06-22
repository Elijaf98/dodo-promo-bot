import { Bot } from 'grammy';
import { config } from '../config/index.js';
import { logger } from '../utils/logger.js';
import type { MyContext } from './context.js';
import { startRouter } from './commands/start.js';
import { helpRouter } from './commands/help.js';
import { adminRouter } from './commands/admin.js';

// Re-export для использования в других модулях
export type { MyContext } from './context.js';

// ============================================
// Создание бота (stateless — без sessions/conversations)
// ============================================

export const bot = new Bot<MyContext>(config.BOT_TOKEN);

// ── Обработчики команд ──
bot.use(adminRouter); // adminRouter первым — перехватывает hears для кнопок
bot.use(startRouter);
bot.use(helpRouter);

// ── Глобальный обработчик ошибок ──
bot.catch((err) => {
  logger.error(
    {
      error: err.error,
      userId: err.ctx.from?.id,
    },
    'Необработанная ошибка бота',
  );
});
