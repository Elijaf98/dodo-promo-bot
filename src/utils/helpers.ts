/**
 * Парсит ссылку ВКонтакте и извлекает screen_name или id
 * Примеры: https://vk.com/ivan_ivanov → 'ivan_ivanov'
 *          https://vk.com/id123456   → 'id123456'
 *          vk.com/club12345         → 'club12345'
 */
export function parseVkUrl(input: string): string | null {
  const trimmed = input.trim();
  // Полная ссылка
  const urlMatch = trimmed.match(/(?:https?:\/\/)?(?:www\.)?vk\.com\/([a-zA-Z0-9_.-]+)/);
  if (urlMatch) return urlMatch[1];
  // Просто screen_name без домена (ivan_ivanov)
  if (/^[a-zA-Z0-9_.-]+$/.test(trimmed)) return trimmed;
  return null;
}

/**
 * Экранирует спецсимволы MarkdownV2 для Telegram
 */
export function escapeMarkdown(text: string): string {
  return text.replace(/[_*[\]()~`>#+\-=|{}.!\\]/g, '\\$&');
}

/**
 * Форматирует число с процентом
 * @example formatPercent(87, 100) → '87%'
 */
export function formatPercent(part: number, total: number): string {
  if (total === 0) return '0%';
  return `${Math.round((part / total) * 100)}%`;
}
