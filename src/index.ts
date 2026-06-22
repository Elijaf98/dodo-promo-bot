// Валидация конфига — при ошибке падаем сразу
import './config/index.js';

import { bot } from './bot/index.js';
import { startCron } from './cron/index.js';
import { logger } from './utils/logger.js';

// process.on('exit') — синхронный, гарантированно пишет до выхода
process.on('exit', (code) => {
  process.stderr.write(`[EXIT] code=${code} pid=${process.pid}\n`);
});

// Ловим все необработанные ошибки синхронно (console.error = sync)
process.on('uncaughtException', (err) => {
  process.stderr.write(`[UNCAUGHT_EXCEPTION] ${err.stack ?? err}\n`);
  process.exit(1);
});

process.on('unhandledRejection', (reason) => {
  process.stderr.write(`[UNHANDLED_REJECTION] ${String(reason)}\n`);
  process.exit(1);
});

logger.info('Запуск Dodo Promo Bot...');
startCron(bot.api);

// Graceful shutdown — тоже sync write перед stop()
process.once('SIGINT', () => {
  process.stderr.write('[SIGNAL] SIGINT received\n');
  bot.stop();
});
process.once('SIGTERM', () => {
  process.stderr.write('[SIGNAL] SIGTERM received\n');
  bot.stop();
});

// Запуск long polling
bot
  .start({
    onStart: (info) => {
      logger.info(
        { username: info.username, id: info.id },
        `✅ Бот запущен: @${info.username}`,
      );
    },
  })
  .then(() => {
    process.stderr.write('[BOT] bot.start() resolved — normal stop or crash\n');
  })
  .catch((err) => {
    process.stderr.write(`[BOT_FATAL] bot.start() rejected: ${err?.stack ?? err}\n`);
    process.exit(1);
  });
