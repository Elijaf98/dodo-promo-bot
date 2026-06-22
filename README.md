# 🍕 Dodo Promo Bot

<p align="center">
  <img src="https://raw.githubusercontent.com/dodopizza/brandbook/master/images/logo-downloads/RU-Dodo-Logo-sRGB.svg" alt="Додо Пицца" width="420">
</p>

<p align="center">
  <b>Telegram-бот для офлайн-промо франчайзи Додо Пицца</b><br>
  QR-коды на листовках → подписки в соцсетях → уникальный промокод → касса
</p>

---

> *«Промокод — это не просто скидка. Это мостик между кассой и соцсетями. Мы автоматизировали этот мостик.»*

---

<p align="center">
  <img alt="Node.js" src="https://img.shields.io/badge/Node.js-20-339933?logo=node.js&logoColor=white">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white">
  <img alt="grammY" src="https://img.shields.io/badge/grammY-1.x-E74C3C?logo=telegram&logoColor=white">
  <img alt="PostgreSQL" src="https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white">
  <img alt="Drizzle ORM" src="https://img.shields.io/badge/Drizzle-ORM-C5F74F?logo=drizzle&logoColor=black">
  <img alt="PM2" src="https://img.shields.io/badge/PM2-5-2B037A?logo=pm2&logoColor=white">
  <img alt="VPS" src="https://img.shields.io/badge/VPS-Beget-FF6600?logoColor=white">
</p>

---

## 📌 О проекте

Клиент — **франчайзи сети Додо Пицца** с несколькими точками продаж. Запущена офлайн-промо-акция: листовки с QR-кодом в пиццериях и на мероприятиях.

**Проблема:** QR-коды вели в никуда — не было способа понять, сколько людей сканирует, с какой точки приходят, выполнили ли они условие подписки, и вообще — работает ли промо-акция.

**Решение:** Telegram-бот, который:
- автоматически проверяет подписки на **Telegram-канал** и **ВКонтакте**
- выдаёт **уникальный промокод** из пула (один раз на человека)
- собирает **полную воронку** по каждой точке продаж
- даёт администратору **реал-тайм аналитику** прямо в Telegram

---

## 🎯 Как это работает

```
Человек сканирует QR на листовке
           │
           ▼
┌──────────────────────────────┐
│  t.me/bot?start=stav_01      │  ← deep link с ID точки
│  (уникальная ссылка для      │
│   каждой пиццерии)           │
└──────────────┬───────────────┘
               │
               ▼
┌──────────────────────────────┐
│  Бот приветствует:           │
│  "Подпишись на канал →       │
│   получи промокод 🎁"        │
└──────────────┬───────────────┘
               │
      ┌────────┴────────┐
      ▼                 ▼
 Telegram API        VK OAuth
  getChatMember()    Авторизация
  (автоматически)    (через кнопку)
      │                 │
      └────────┬────────┘
               ▼
┌──────────────────────────────┐
│  Подписки подтверждены ✅    │
│  Выдаём уникальный промокод  │
│  из пула (транзакция в БД)   │
└──────────────┬───────────────┘
               │
               ▼
┌──────────────────────────────┐
│  🎉 PKJQD                   │
│  Покажи на кассе!            │
│  (один раз, одна пицца)      │
└──────────────────────────────┘
```

---

## ✨ Возможности

### 👤 Для пользователя
| Функция | Описание |
|---------|----------|
| 🔗 QR deep links | Каждая точка продаж имеет уникальную ссылку — трафик не смешивается |
| ✅ Авто-проверка подписки TG | Не нужно ничего нажимать — бот сам проверяет через API |
| 🔐 VK OAuth | Авторизация через официальный OAuth VK, не на доверии |
| 🎁 Промокод | Уникальный код из пула, выдаётся один раз навсегда |
| 🔔 Рассылки | Подписка/отписка от промо-рассылок (152-ФЗ соблюдён) |
| 📋 Повторный визит | Бот помнит промокод — покажет снова если забыл |

### 🔧 Для администратора (внутри Telegram)
| Команда | Описание |
|---------|----------|
| 📊 Статистика | Воронка: зашли → подписались → получили промокод |
| 📍 По точкам | Аналитика по каждой пиццерии отдельно |
| 👤 Блогеры | Трекинг переходов с реферальных ссылок |
| 🎟 Промокоды | Остатки по типам + алерт при < 20 шт. |
| ⬆️ Загрузить коды | Батч-загрузка через текст или CSV-файл |
| 📤 Экспорт CSV | Все участники с полями telegram_id, source, promo_code |
| 📣 Рассылка | Массовая рассылка с фото подписчикам бота |

---

## 🏗️ Архитектура

```
┌─────────────────────────────────────────────────────────┐
│                      Telegram Bot API                   │
│                   (grammY, polling mode)                │
└──────────────────────────┬──────────────────────────────┘
                           │
          ┌────────────────┼────────────────┐
          ▼                ▼                ▼
   ┌────────────┐  ┌──────────────┐  ┌───────────────┐
   │  commands/ │  │  middleware/ │  │  keyboards/   │
   │  start.ts  │  │  auth.ts     │  │  index.ts     │
   │  admin.ts  │  │  rate-limit  │  │               │
   └──────┬─────┘  └──────────────┘  └───────────────┘
          │
          ▼
┌─────────────────────────────────────────────────────────┐
│                    services/ (бизнес-логика)             │
│  subscription-checker.ts │ promo-code.ts │ analytics.ts │
│  user.ts                 │ broadcast.ts  │ vk-oauth.ts  │
└──────────────────────────┬──────────────────────────────┘
                           │
          ┌────────────────┼────────────────┐
          ▼                ▼                ▼
   ┌────────────┐  ┌──────────────┐  ┌───────────────┐
   │ PostgreSQL │  │   VK API     │  │  Telegram API │
   │ (Drizzle)  │  │  (undici)    │  │  (getChatMember│
   │ schema:dodo│  │              │  │   sendMessage)│
   └────────────┘  └──────────────┘  └───────────────┘
```

**Ключевое архитектурное решение:** сервисный слой полностью отделён от бота — в будущем можно добавить MAX-бот (ВКонтакте Мессенджер), который использует те же сервисы и ту же БД.

---

## 📊 Трекинг источников трафика

Каждый QR-код — это уникальный deep link:

```
t.me/dodocodes_bot?start=stav_01       ← точка №1
t.me/dodocodes_bot?start=stav_02       ← точка №2
t.me/dodocodes_bot?start=box           ← наклейка на коробке пиццы
t.me/dodocodes_bot?start=blg_ivanov    ← блогер Иванов
t.me/dodocodes_bot?start=flyer_may     ← листовка май
```

Slug сохраняется в поле `source_ref` таблицы `dodo_users`. В админке — фильтрация и статистика по любому источнику.

```
📍 По точкам — Сводка

🏪 Точка №1: 67 чел. → 54 промо (81%)
🏪 Точка №2: 43 чел. → 35 промо (81%)
📦 Коробки пиццы: 12 чел. → 9 промо (75%)
🔗 Прямой вход: 44 чел.
──────────────────────
👤 Всего: 166 | 🎁 Промо: 132 | 📈 Конверсия: 79%
```

---

## 🗄️ Схема базы данных

```
dodo_cities           dodo_locations
─────────────         ──────────────────
id (PK)         ┐     id (PK)
slug            │ 1:N city_id (FK) ──────┐
name            ┘     slug               │
telegram_channel_id   name               │
vk_group_id           address            │
                       is_active          │
                                          │
dodo_users            dodo_promo_codes   │
──────────────        ──────────────────  │
id (PK)               id (PK)            │
telegram_id (UQ)      code (UQ)          │
source_location_id ───┘ (FK→locations)   │
source_ref ← raw slug  promo_type_id (FK)│
telegram_subscribed    city_id (FK)───────┘
vk_subscribed          is_used
all_subscribed         used_by_user_id (FK)
promo_issued           used_at
notification_enabled
                       dodo_promo_types
dodo_events            ──────────────────
──────────────         id (PK)
user_id (FK)           name
event_type             description
created_at             is_active
```

---

## 📈 Результаты

<p align="center">
  <img src="https://raw.githubusercontent.com/dodopizza/brandbook/master/images/logo-downloads/RU_DodoPizza_Sign.svg" alt="Додо" width="80">
</p>

| Метрика | Результат |
|---------|-----------|
| 🔗 Deep link QR-трекинг | Видим конверсию по каждой точке продаж |
| 🎁 Промокоды | Автоматическая выдача, дубли исключены на уровне транзакций БД |
| 📣 Рассылки | Охват 100+ подписчиков без внешних сервисов |
| 📊 Аналитика | Полная воронка: скан → подписка → промокод |
| ⚡ Uptime | 99%+ на PM2, polling-режим без webhook |
| 🔒 Безопасность | 152-ФЗ: данные на российском VPS, без Supabase и Firebase |

---

## 🔧 Стек технологий

| Слой | Технология |
|------|-----------|
| **Runtime** | Node.js 20+ |
| **Language** | TypeScript (strict mode, без `any`) |
| **Bot framework** | [grammY](https://grammy.dev) v1 |
| **Database** | PostgreSQL 16, схема `dodo` |
| **ORM** | Drizzle ORM |
| **HTTP client** | undici (встроен в Node.js) |
| **Process manager** | PM2 (polling, без webhook) |
| **Hosting** | VPS Beget |
| **Auth (VK)** | VK OAuth 2.0 |
| **Scheduler** | node-cron |

---

## 🗂️ Структура проекта

```
dodo-promo-bot/
├── src/
│   ├── bot/
│   │   ├── commands/
│   │   │   ├── start.ts          # /start + весь пользовательский flow
│   │   │   └── admin.ts          # Панель администратора
│   │   ├── keyboards/index.ts    # Inline и Reply клавиатуры
│   │   └── middleware/
│   │       ├── auth.ts           # Проверка ADMIN_IDS
│   │       └── rate-limit.ts     # Анти-спам (1 req/5s)
│   ├── services/
│   │   ├── subscription-checker.ts  # TG getChatMember + VK OAuth
│   │   ├── promo-code.ts            # Выдача + остатки (транзакции)
│   │   ├── user.ts                  # Upsert пользователей
│   │   ├── analytics.ts             # Воронка, по точкам, экспорт CSV
│   │   └── broadcast.ts             # Массовые рассылки
│   ├── db/
│   │   ├── schema.ts             # Drizzle-схема (единственный источник истины)
│   │   └── connection.ts         # pg Pool + Drizzle instance
│   └── config/
│       ├── index.ts              # Zod-валидация .env
│       └── channels.ts           # Маппинг город → каналы
├── .env.example
├── ecosystem.config.js           # PM2 конфиг
└── drizzle.config.ts
```

---

## 🚀 Запуск

```bash
# 1. Клонировать репозиторий
git clone https://github.com/Elijaf98/Project.git
cd Project/DoDo_Bot

# 2. Установить зависимости
npm install

# 3. Создать .env из шаблона
cp .env.example .env
# Заполнить BOT_TOKEN, DATABASE_URL, ADMIN_IDS, STAVROPOL_TG_CHANNEL_ID

# 4. Применить схему к БД
npm run db:push

# 5. Запустить в dev-режиме
npm run dev
```

**Продакшн через PM2:**
```bash
npm run build
pm2 start ecosystem.config.js
pm2 save
```

---

## 🔑 Переменные окружения

```env
# Telegram Bot
BOT_TOKEN=123456789:AABBCCDDEEFFGGHHIIJJKKLLMMNNOOPPqqrr

# Администраторы (Telegram user ID через запятую)
ADMIN_IDS=123456789,987654321

# PostgreSQL
DATABASE_URL=postgresql://user:password@host:5432/dbname
DATABASE_SCHEMA=dodo

# Telegram-канал для проверки подписки
STAVROPOL_TG_CHANNEL_ID=-1001234567890

# VK OAuth (Фаза 2)
# VK_APP_ID=
# VK_APP_SECRET=
# VK_SERVICE_KEY=

NODE_ENV=production
LOG_LEVEL=info
```

---

## 🔐 Безопасность

- ✅ Данные хранятся **только на российском VPS** (152-ФЗ)
- ✅ Без Supabase, Firebase, n8n и других зарубежных сервисов
- ✅ Rate limiting: 1 запрос `/start` в 5 секунд на пользователя
- ✅ Промокоды выдаются через **транзакцию БД** — дубли невозможны
- ✅ Секреты не попадают в репозиторий (`.env.example` с заглушками)
- ✅ `ADMIN_IDS` через env — хардкод admin ID в коде отсутствует

---

## 🗺️ Roadmap

- [x] Telegram-бот + проверка подписки TG
- [x] VK OAuth + авто-проверка подписки VK
- [x] Выдача уникальных промокодов из пула
- [x] Deep link QR-трекинг по точкам продаж
- [x] Панель администратора в Telegram
- [x] Массовые рассылки (с фото, rate-limited)
- [x] Трекинг рефералов (блогеры, коробки)
- [ ] MAX-бот (ВКонтакте Мессенджер) — Фаза 2
- [ ] Веб-панель аналитики

---

<p align="center">
  <img src="https://raw.githubusercontent.com/dodopizza/brandbook/master/images/logo-downloads/RU-Dodo-Logo-sRGB.svg" alt="Додо Пицца" width="300">
</p>

<p align="center">
  Сделано с 🍕 агентством <b><a href="https://faramir-ai.com">FaraMirAI</a></b> — AI-first разработка production-продуктов для бизнеса.
</p>
