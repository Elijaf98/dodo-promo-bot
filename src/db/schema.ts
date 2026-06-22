import {
  pgSchema,
  serial,
  varchar,
  bigint,
  boolean,
  integer,
  jsonb,
  text,
  timestamp,
  index,
} from 'drizzle-orm/pg-core';
import { relations } from 'drizzle-orm';

// Схема "dodo" — отдельный раздел для DoDo Promo Bot
// Паттерн: dodo.dodo_* (аналогично themis.th_*, jarvis.jas_*)
const dodo = pgSchema('dodo');

// ============================================
// Города
// ============================================
export const cities = dodo.table('dodo_cities', {
  id:                serial('id').primaryKey(),
  slug:              varchar('slug', { length: 50 }).unique().notNull(),
  name:              varchar('name', { length: 100 }).notNull(),
  telegramChannelId: varchar('telegram_channel_id', { length: 100 }),
  vkGroupId:         bigint('vk_group_id', { mode: 'number' }),
  maxChannelId:      varchar('max_channel_id', { length: 100 }),
  isActive:          boolean('is_active').default(true),
  createdAt:         timestamp('created_at', { withTimezone: true }).defaultNow(),
});

// ============================================
// Точки (пиццерии)
// ============================================
export const locations = dodo.table('dodo_locations', {
  id:        serial('id').primaryKey(),
  cityId:    integer('city_id').notNull().references(() => cities.id),
  slug:      varchar('slug', { length: 50 }).unique().notNull(),
  name:      varchar('name', { length: 200 }).notNull(),
  address:   varchar('address', { length: 500 }),
  isActive:  boolean('is_active').default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
});

// ============================================
// Пользователи
// ============================================
export const users = dodo.table(
  'dodo_users',
  {
    id:                 serial('id').primaryKey(),

    // Идентификаторы на разных платформах
    telegramId:         bigint('telegram_id', { mode: 'number' }).unique(),
    vkId:               bigint('vk_id', { mode: 'number' }),
    maxUserId:          bigint('max_user_id', { mode: 'number' }),

    // Откуда пришёл пользователь
    sourcePlatform:     varchar('source_platform', { length: 20 }).default('telegram'),
    sourceLocationId:   integer('source_location_id').references(() => locations.id),
    sourceRef:          varchar('source_ref', { length: 50 }), // raw slug из deep link (?start=flyer / ?start=blg_ivanov)

    // Профиль из Telegram
    firstName:          varchar('first_name', { length: 100 }),
    lastName:           varchar('last_name', { length: 100 }),
    username:           varchar('username', { length: 100 }),

    // Статусы подписок
    telegramSubscribed: boolean('telegram_subscribed').default(false),
    vkSubscribed:       boolean('vk_subscribed').default(false),
    maxSubscribed:      boolean('max_subscribed').default(false),

    // Статус в воронке
    allSubscribed:        boolean('all_subscribed').default(false),
    promoIssued:          boolean('promo_issued').default(false),

    // Рекламные рассылки (по закону о рекламе — пользователь может отписаться)
    notificationEnabled:  boolean('notification_enabled').default(true),

    createdAt:          timestamp('created_at', { withTimezone: true }).defaultNow(),
    updatedAt:          timestamp('updated_at', { withTimezone: true }).defaultNow(),
  },
  (table) => [
    index('dodo_idx_users_vk_id').on(table.vkId),
    index('dodo_idx_users_max_id').on(table.maxUserId),
  ],
);

// ============================================
// Типы промокодов
// ============================================
export const promoTypes = dodo.table('dodo_promo_types', {
  id:          serial('id').primaryKey(),
  name:        varchar('name', { length: 100 }).notNull(),
  description: varchar('description', { length: 500 }),
  isActive:    boolean('is_active').default(true),
  createdAt:   timestamp('created_at', { withTimezone: true }).defaultNow(),
});

// ============================================
// Промокоды
// ============================================
export const promoCodes = dodo.table(
  'dodo_promo_codes',
  {
    id:           serial('id').primaryKey(),
    code:         varchar('code', { length: 50 }).unique().notNull(),
    promoTypeId:  integer('promo_type_id').notNull().references(() => promoTypes.id),
    cityId:       integer('city_id').notNull().references(() => cities.id),

    isUsed:       boolean('is_used').default(false),
    usedByUserId: integer('used_by_user_id').references(() => users.id),
    usedAt:       timestamp('used_at', { withTimezone: true }),

    loadedAt:      timestamp('loaded_at', { withTimezone: true }).defaultNow(),
    loadedByAdmin: bigint('loaded_by_admin', { mode: 'number' }),
  },
  (table) => [
    index('dodo_idx_promo_available').on(table.cityId, table.isUsed),
  ],
);

// ============================================
// Лог проверок подписок
// ============================================
export const subscriptionChecks = dodo.table(
  'dodo_subscription_checks',
  {
    id:           serial('id').primaryKey(),
    userId:       integer('user_id').notNull().references(() => users.id),
    platform:     varchar('platform', { length: 20 }).notNull(),      // 'telegram' | 'vk' | 'max'
    isSubscribed: boolean('is_subscribed').notNull(),
    checkMethod:  varchar('check_method', { length: 30 }).notNull(),  // 'api_auto' | 'oauth' | 'trust_button'
    checkedAt:    timestamp('checked_at', { withTimezone: true }).defaultNow(),
  },
  (table) => [
    index('dodo_idx_sub_checks_user').on(table.userId),
  ],
);

// ============================================
// Лог действий админа
// ============================================
export const adminLogs = dodo.table('dodo_admin_logs', {
  id:              serial('id').primaryKey(),
  adminTelegramId: bigint('admin_telegram_id', { mode: 'number' }).notNull(),
  action:          varchar('action', { length: 50 }).notNull(),
  details:         jsonb('details'),
  createdAt:       timestamp('created_at', { withTimezone: true }).defaultNow(),
});

// ============================================
// VK OAuth состояния
// ============================================
export const vkOauthStates = dodo.table(
  'dodo_vk_oauth_states',
  {
    id:             serial('id').primaryKey(),
    state:          varchar('state', { length: 100 }).unique().notNull(),
    telegramUserId: bigint('telegram_user_id', { mode: 'number' }).notNull(),
    createdAt:      timestamp('created_at', { withTimezone: true }).defaultNow(),
    expiresAt:      timestamp('expires_at', { withTimezone: true }).notNull(),
    isUsed:         boolean('is_used').default(false),
  },
  (table) => [
    index('dodo_idx_vk_oauth_expires').on(table.expiresAt),
  ],
);

// ============================================
// События / клики кнопок
// ============================================
export const events = dodo.table(
  'dodo_events',
  {
    id:        serial('id').primaryKey(),
    userId:    integer('user_id').references(() => users.id),
    eventType: varchar('event_type', { length: 50 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  },
  (table) => [
    index('dodo_idx_events_type').on(table.eventType),
    index('dodo_idx_events_user').on(table.userId),
    index('dodo_idx_events_created').on(table.createdAt),
  ],
);

// ============================================
// Рассылки
// ============================================
export const broadcasts = dodo.table('dodo_broadcasts', {
  id:           serial('id').primaryKey(),
  text:         text('text').notNull(),
  photoFileId:  varchar('photo_file_id', { length: 200 }),
  sentBy:       bigint('sent_by', { mode: 'number' }),
  totalSent:    integer('total_sent').default(0),
  totalFailed:  integer('total_failed').default(0),
  createdAt:    timestamp('created_at', { withTimezone: true }).defaultNow(),
  sentAt:       timestamp('sent_at', { withTimezone: true }),
});

// ============================================
// Relations
// ============================================
export const citiesRelations = relations(cities, ({ many }) => ({
  locations:  many(locations),
  promoCodes: many(promoCodes),
}));

export const locationsRelations = relations(locations, ({ one, many }) => ({
  city:  one(cities, { fields: [locations.cityId], references: [cities.id] }),
  users: many(users),
}));

export const usersRelations = relations(users, ({ one, many }) => ({
  sourceLocation:     one(locations, { fields: [users.sourceLocationId], references: [locations.id] }),
  promoCodes:         many(promoCodes),
  subscriptionChecks: many(subscriptionChecks),
}));

export const promoTypesRelations = relations(promoTypes, ({ many }) => ({
  promoCodes: many(promoCodes),
}));

export const promoCodesRelations = relations(promoCodes, ({ one }) => ({
  promoType:   one(promoTypes, { fields: [promoCodes.promoTypeId], references: [promoTypes.id] }),
  city:        one(cities, { fields: [promoCodes.cityId], references: [cities.id] }),
  usedByUser:  one(users, { fields: [promoCodes.usedByUserId], references: [users.id] }),
}));

export const subscriptionChecksRelations = relations(subscriptionChecks, ({ one }) => ({
  user: one(users, { fields: [subscriptionChecks.userId], references: [users.id] }),
}));

// ============================================
// TypeScript типы
// ============================================
export type City     = typeof cities.$inferSelect;
export type NewCity  = typeof cities.$inferInsert;

export type Location    = typeof locations.$inferSelect;
export type NewLocation = typeof locations.$inferInsert;

export type User    = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;

export type PromoType          = typeof promoTypes.$inferSelect;
export type PromoCode          = typeof promoCodes.$inferSelect;
export type SubscriptionCheck  = typeof subscriptionChecks.$inferSelect;
export type AdminLog           = typeof adminLogs.$inferSelect;
export type VkOauthState       = typeof vkOauthStates.$inferSelect;
export type BotEvent           = typeof events.$inferSelect;
