import { Composer } from 'grammy';
import type { MyContext } from '../context.js';

export const helpRouter = new Composer<MyContext>();

helpRouter.command('help', async (ctx) => {
  await ctx.reply(
    `🍕 Додо Пицца — бот с промокодами\n\n` +
      `Как получить промокод:\n` +
      `1. Отсканируй QR-код на листовке\n` +
      `2. Подпишись на наши соцсети\n` +
      `3. Получи промокод и используй на кассе\n\n` +
      `Вопросы? Пиши сюда: @erneste_parcifany`,
  );
});
