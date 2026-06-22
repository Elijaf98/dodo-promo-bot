-- ============================================
-- Dodo Promo Bot — Схема базы данных
-- PostgreSQL, схема "dodo" в БД "faramirai"
-- ============================================

CREATE SCHEMA IF NOT EXISTS dodo;

-- ============================================
-- Города
-- Каждый город — отдельный набор каналов и точек
-- ============================================
CREATE TABLE dodo.cities (
    id              SERIAL PRIMARY KEY,
    slug            VARCHAR(50) UNIQUE NOT NULL,  -- 'stavropol', 'essentuki'
    name            VARCHAR(100) NOT NULL,        -- 'Ставрополь'
    telegram_channel_id VARCHAR(100),             -- '@dodo_stavropol' или числовой ID
    vk_group_id     BIGINT,                       -- ID группы ВКонтакте
    max_channel_id  VARCHAR(100),                 -- ID канала в MAX (будет позже)
    is_active       BOOLEAN DEFAULT true,
    created_at      TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================
-- Точки (пиццерии)
-- Привязаны к городу. QR-код ведёт на конкретную точку
-- ============================================
CREATE TABLE dodo.locations (
    id              SERIAL PRIMARY KEY,
    city_id         INTEGER NOT NULL REFERENCES dodo.cities(id),
    slug            VARCHAR(50) UNIQUE NOT NULL,  -- 'stav_01', 'stav_02' — используется в deep link
    name            VARCHAR(200) NOT NULL,        -- 'Додо Пицца ТЦ Космос'
    address         VARCHAR(500),
    is_active       BOOLEAN DEFAULT true,
    created_at      TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================
-- Пользователи
-- Один пользователь = одна строка, хранит ID со всех платформ
-- ============================================
CREATE TABLE dodo.users (
    id              SERIAL PRIMARY KEY,
    
    -- Идентификаторы на разных платформах (nullable — привязка постепенная)
    telegram_id     BIGINT UNIQUE,                -- Telegram user ID
    vk_id           BIGINT,                       -- VK user ID (из OAuth)
    max_user_id     BIGINT,                       -- MAX user ID (будет позже)
    
    -- Откуда пришёл пользователь
    source_platform VARCHAR(20) DEFAULT 'telegram', -- 'telegram' или 'max' (откуда первый раз пришёл)
    source_location_id INTEGER REFERENCES dodo.locations(id), -- С какой точки (QR-код)
    
    -- Профиль (из Telegram API)
    first_name      VARCHAR(100),
    last_name       VARCHAR(100),
    username        VARCHAR(100),
    
    -- Статусы подписок (кэш последней проверки)
    telegram_subscribed BOOLEAN DEFAULT false,
    vk_subscribed       BOOLEAN DEFAULT false,
    max_subscribed      BOOLEAN DEFAULT false,     -- Для MVP: true по нажатию кнопки
    
    -- Статус в воронке
    all_subscribed  BOOLEAN DEFAULT false,         -- Все подписки подтверждены
    promo_issued    BOOLEAN DEFAULT false,          -- Промокод выдан
    
    created_at      TIMESTAMPTZ DEFAULT NOW(),
    updated_at      TIMESTAMPTZ DEFAULT NOW()
);

-- Индекс для быстрого поиска по VK ID (при OAuth callback)
CREATE INDEX idx_users_vk_id ON dodo.users(vk_id) WHERE vk_id IS NOT NULL;
CREATE INDEX idx_users_max_user_id ON dodo.users(max_user_id) WHERE max_user_id IS NOT NULL;

-- ============================================
-- Типы промокодов
-- Картошка фри, соус, ингредиент и т.д.
-- ============================================
CREATE TABLE dodo.promo_types (
    id              SERIAL PRIMARY KEY,
    name            VARCHAR(100) NOT NULL,        -- 'Картошка фри'
    description     VARCHAR(500),                 -- 'Бесплатная порция картошки фри при любом заказе'
    is_active       BOOLEAN DEFAULT true,
    created_at      TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================
-- Промокоды
-- Предзагруженные коды. Один код = одно использование
-- ============================================
CREATE TABLE dodo.promo_codes (
    id              SERIAL PRIMARY KEY,
    code            VARCHAR(50) UNIQUE NOT NULL,   -- Сам промокод: 'DODO-FR-A1B2C3'
    promo_type_id   INTEGER NOT NULL REFERENCES dodo.promo_types(id),
    city_id         INTEGER NOT NULL REFERENCES dodo.cities(id),
    
    -- Статус
    is_used         BOOLEAN DEFAULT false,
    used_by_user_id INTEGER REFERENCES dodo.users(id),
    used_at         TIMESTAMPTZ,
    
    -- Мета
    loaded_at       TIMESTAMPTZ DEFAULT NOW(),     -- Когда загружен в базу
    loaded_by_admin BIGINT                         -- Telegram ID админа, загрузившего код
);

-- Индекс для быстрого поиска свободного промокода
CREATE INDEX idx_promo_codes_available ON dodo.promo_codes(city_id, is_used) WHERE is_used = false;

-- ============================================
-- Лог проверок подписок
-- Каждая проверка записывается для аналитики
-- ============================================
CREATE TABLE dodo.subscription_checks (
    id              SERIAL PRIMARY KEY,
    user_id         INTEGER NOT NULL REFERENCES dodo.users(id),
    platform        VARCHAR(20) NOT NULL,          -- 'telegram', 'vk', 'max'
    is_subscribed   BOOLEAN NOT NULL,
    check_method    VARCHAR(30) NOT NULL,          -- 'api_auto', 'oauth', 'trust_button'
    checked_at      TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_sub_checks_user ON dodo.subscription_checks(user_id);

-- ============================================
-- Лог действий админа
-- Загрузки промокодов, изменения настроек
-- ============================================
CREATE TABLE dodo.admin_logs (
    id              SERIAL PRIMARY KEY,
    admin_telegram_id BIGINT NOT NULL,
    action          VARCHAR(50) NOT NULL,          -- 'upload_codes', 'view_stats', 'add_location'
    details         JSONB,                         -- Доп. информация (количество кодов, город и т.д.)
    created_at      TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================
-- VK OAuth состояния
-- Для безопасной привязки VK аккаунта через OAuth
-- ============================================
CREATE TABLE dodo.vk_oauth_states (
    id              SERIAL PRIMARY KEY,
    state           VARCHAR(100) UNIQUE NOT NULL,  -- Уникальный state параметр
    telegram_user_id BIGINT NOT NULL,
    created_at      TIMESTAMPTZ DEFAULT NOW(),
    expires_at      TIMESTAMPTZ NOT NULL,          -- Истекает через 10 минут
    is_used         BOOLEAN DEFAULT false
);

-- Автоочистка истёкших state-ов (вызывать по CRON или при каждом запросе)
CREATE INDEX idx_vk_oauth_expires ON dodo.vk_oauth_states(expires_at) WHERE is_used = false;

-- ============================================
-- Начальные данные: Ставрополь
-- ============================================
INSERT INTO dodo.cities (slug, name, telegram_channel_id, vk_group_id)
VALUES ('stavropol', 'Ставрополь', NULL, NULL);
-- telegram_channel_id и vk_group_id заполняются в .env и при деплое

INSERT INTO dodo.locations (city_id, slug, name) VALUES
    ((SELECT id FROM dodo.cities WHERE slug = 'stavropol'), 'stav_01', 'Додо Пицца — точка 1'),
    ((SELECT id FROM dodo.cities WHERE slug = 'stavropol'), 'stav_02', 'Додо Пицца — точка 2'),
    ((SELECT id FROM dodo.cities WHERE slug = 'stavropol'), 'stav_03', 'Додо Пицца — точка 3'),
    ((SELECT id FROM dodo.cities WHERE slug = 'stavropol'), 'stav_04', 'Додо Пицца — точка 4'),
    ((SELECT id FROM dodo.cities WHERE slug = 'stavropol'), 'stav_05', 'Додо Пицца — точка 5'),
    ((SELECT id FROM dodo.cities WHERE slug = 'stavropol'), 'stav_06', 'Додо Пицца — точка 6'),
    ((SELECT id FROM dodo.cities WHERE slug = 'stavropol'), 'stav_07', 'Додо Пицца — точка 7');

-- Типы промокодов
INSERT INTO dodo.promo_types (name, description) VALUES
    ('Картошка фри', 'Бесплатная порция картошки фри'),
    ('Соус', 'Бесплатный соус на выбор'),
    ('Ингредиент', 'Бесплатный дополнительный ингредиент к пицце');
