import { type Context } from 'grammy';

/**
 * Контекст бота — базовый Context без sessions/conversations.
 * Stateless подход: всё состояние хранится в БД, не в памяти.
 */
export type MyContext = Context;
