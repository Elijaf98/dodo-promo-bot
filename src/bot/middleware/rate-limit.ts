import { Middleware } from 'grammy';
import type { MyContext } from '../context.js';

// userId → timestamp последнего запроса (отдельные Map для разных лимитов)
const startLimitMap    = new Map<number, number>();
const callbackLimitMap = new Map<number, number>();

const START_LIMIT_MS    = 5_000; // 5 секунд между /start
const CALLBACK_LIMIT_MS = 2_000; // 2 секунды между callback-нажатиями

/**
 * Rate limiter для команды /start.
 * Максимум 1 запрос в 5 секунд на пользователя.
 */
export function startRateLimit(): Middleware<MyContext> {
  return async (ctx, next) => {
    const userId = ctx.from?.id;
    if (!userId) { await next(); return; }

    const now = Date.now();
    const last = startLimitMap.get(userId);
    if (last && now - last < START_LIMIT_MS) return;

    startLimitMap.set(userId, now);
    await next();
  };
}

/**
 * Rate limiter для callback-кнопок (check_tg и др.).
 * Максимум 1 нажатие в 2 секунды на пользователя.
 * При превышении — показывает тост, не висит.
 */
export function callbackRateLimit(): Middleware<MyContext> {
  return async (ctx, next) => {
    const userId = ctx.from?.id;
    if (!userId) { await next(); return; }

    const now = Date.now();
    const last = callbackLimitMap.get(userId);

    if (last && now - last < CALLBACK_LIMIT_MS) {
      if ('answerCallbackQuery' in ctx) {
        await ctx.answerCallbackQuery({ text: '⏳ Подожди секунду...' });
      }
      return;
    }

    callbackLimitMap.set(userId, now);
    await next();
  };
}
