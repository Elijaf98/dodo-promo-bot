import { config } from './index.js';

export interface LocationConfig {
  slug: string;
  name: string;
  address?: string;
}

export interface CityConfig {
  slug: string;
  name: string;
  telegramChannelId: string;
  /** Публичная t.me ссылка — для инлайн-кнопки «Перейти в канал» */
  telegramChannelUrl?: string;
  vkGroupId?: number;
  maxChannelId?: string;
  locations: LocationConfig[];
}

/**
 * Маппинг городов → каналы и точки.
 * Данные о точках хранятся в БД, здесь — конфиг каналов для подписки.
 * При добавлении нового города — добавить объект в массив и переменные в .env.
 */
export const cities: CityConfig[] = [
  {
    slug: 'stavropol',
    name: 'Ставрополь',
    telegramChannelId: config.STAVROPOL_TG_CHANNEL_ID,
    telegramChannelUrl: 'https://t.me/+wc6NGXkdhG8yZDQy',
    vkGroupId: config.STAVROPOL_VK_GROUP_ID,
    maxChannelId: config.STAVROPOL_MAX_CHANNEL_ID,
    // Точки из БД (locations), здесь только для справки
    locations: [],
  },
];

/**
 * Найти конфиг города по slug точки.
 * slug точки: 'stav_01' → префикс 'stav' → город 'stavropol'
 */
export function getCityByLocationSlug(locationSlug: string): CityConfig | undefined {
  const prefix = locationSlug.split('_')[0];
  const prefixToCity: Record<string, string> = {
    stav: 'stavropol',
    // ess: 'essentuki',  // Фаза 2
    // kor: 'korenovsk',  // Фаза 2
  };
  const citySlug = prefixToCity[prefix];
  return cities.find((c) => c.slug === citySlug);
}

/**
 * Найти конфиг города по его slug.
 */
export function getCityBySlug(slug: string): CityConfig | undefined {
  return cities.find((c) => c.slug === slug);
}
