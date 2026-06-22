import { Middleware } from 'grammy';
import { config } from '../../config/index.js';
import type { MyContext } from '../context.js';

/**
 * Middleware: проверяет, является ли пользователь администратором.
 * Если нет — просто пропускает без ответа (не раскрывает наличие админки).
 */
export function adminOnly(): Middleware<MyContext> {
  return async (ctx, next) => {
    const userId = ctx.from?.id;
    if (!userId || !config.ADMIN_IDS.includes(userId)) {
      return; // Тихо игнорируем
    }
    await next();
  };
}

/**
 * Проверить, является ли пользователь администратором (утилита для хендлеров)
 */
export function isAdmin(userId: number): boolean {
  return config.ADMIN_IDS.includes(userId);
}
