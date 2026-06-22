# Dodo Promo Bot — INTEGRATIONS.md

## Внешние API и интеграции

---

## 1. Telegram Bot API

Используем через grammY (https://grammy.dev). Не нужно делать сырые HTTP-запросы — grammY оборачивает всё.

### Проверка подписки на канал

```typescript
// grammY метод — проверить, подписан ли пользователь на канал
const member = await bot.api.getChatMember(channelId, userId);
// member.status: 'creator' | 'administrator' | 'member' | 'restricted' | 'left' | 'kicked'

const isSubscribed = ['creator', 'administrator', 'member', 'restricted'].includes(member.status);
```

**Требования:**
- Бот должен быть **администратором** канала/группы Додо
- `channelId` — числовой ID (например, `-1001234567890`) или username (`@dodo_stavropol`)
- `userId` — Telegram user ID (берётся из `ctx.from.id`)

### Deep link обработка

```typescript
// URL: https://t.me/DodoPromoBot?start=stav_01
// grammY автоматически парсит payload
bot.command('start', async (ctx) => {
  const locationSlug = ctx.match; // 'stav_01'
});
```

### Режим работы: Long Polling

На Beget VPS используем polling (не webhook). В grammY:
```typescript
bot.start(); // Запускает long polling
```

---

## 2. VK API

### 2.1. VK OAuth — привязка аккаунта

**Цель:** Получить VK user ID пользователя для проверки подписки.

**Шаг 1:** Создать VK-приложение на https://id.vk.com/about/business/go

- Тип: Веб-приложение
- Redirect URI: `https://your-domain.ru/vk/callback` (нужен домен с HTTPS)
- Получить: `VK_APP_ID` и `VK_APP_SECRET`

**Шаг 2:** Генерация OAuth-ссылки

```
https://id.vk.com/authorize?
  response_type=code&
  client_id={VK_APP_ID}&
  redirect_uri={VK_REDIRECT_URI}&
  state={unique_state}&
  scope=groups&
  code_challenge={pkce_challenge}&
  code_challenge_method=S256
```

- `state` — уникальный токен, привязанный к Telegram user ID (хранится в таблице `vk_oauth_states`)
- `scope=groups` — минимальные права, только проверка подписки
- VK использует OAuth 2.1 с PKCE (обязательно)

**Шаг 3:** Обработка callback

VK редиректит на `{VK_REDIRECT_URI}?code={code}&state={state}`

```typescript
// 1. Найти state в БД → получить telegram_user_id
// 2. Обменять code на access_token:
const response = await fetch('https://id.vk.com/oauth2/auth', {
  method: 'POST',
  body: new URLSearchParams({
    grant_type: 'authorization_code',
    code: code,
    client_id: VK_APP_ID,
    client_secret: VK_APP_SECRET,
    redirect_uri: VK_REDIRECT_URI,
    code_verifier: pkce_verifier
  })
});
// response.user_id — VK ID пользователя
// 3. Сохранить vk_id в таблицу users
// 4. Проверить подписку
// 5. Отправить результат в Telegram-бот
```

**Важно:** Для VK OAuth callback нужен простой HTTP-сервер (Express/Fastify) на отдельном порту. Это единственная часть проекта, которая требует домен с HTTPS.

### 2.2. Альтернатива OAuth — ссылка ВК от пользователя

Если пользователь не может/не хочет проходить OAuth, бот предлагает вставить ссылку на свой VK-профиль.

```typescript
// Парсинг ссылки: https://vk.com/ivan_ivanov или https://vk.com/id123456
const screenName = parseVkUrl(userInput); // 'ivan_ivanov' или 'id123456'

// Получение числового user_id через VK API
const response = await fetch(
  `https://api.vk.com/method/users.get?user_ids=${screenName}&v=5.199&access_token=${VK_SERVICE_KEY}`
);
// response.response[0].id — числовой VK user ID
```

### 2.3. Проверка подписки на группу

```typescript
// Метод groups.isMember — проверка подписки
const response = await fetch(
  `https://api.vk.com/method/groups.isMember?` +
  `group_id=${VK_GROUP_ID}&user_id=${vkUserId}&v=5.199&access_token=${VK_SERVICE_KEY}`
);
// response.response === 1 → подписан
// response.response === 0 → не подписан
```

**Требования:**
- `VK_SERVICE_KEY` — сервисный ключ VK-приложения (не путать с ключом сообщества)
- `VK_GROUP_ID` — числовой ID группы Додо ВКонтакте (без минуса)
- Бот НЕ должен быть админом группы — `groups.isMember` работает для любых публичных групп
- Rate limit VK API: 3 запроса в секунду на сервисный ключ

---

## 3. MAX Bot API (Фаза 2 — заглушка)

### Текущее состояние (MVP)

Проверка MAX = кнопка "Я подписался" без реальной проверки API.

### Будущая интеграция

```
API домен: https://platform-api.max.ru
Авторизация: заголовок Authorization: {MAX_BOT_TOKEN}
Rate limit: 30 rps
```

**Создание бота:**
- Через @MasterBot в MAX
- Требуется верификация юридического лица РФ

**Проверка подписки:**
```
GET /chats/{chatId}/members
Authorization: {MAX_BOT_TOKEN}
```

**Связывание аккаунтов (код-мост):**
- Telegram-бот генерирует уникальный код
- Пользователь стартует MAX-бот с deep link, содержащим код
- MAX-бот связывает max_user_id с telegram_id через общую БД

### Подготовка в коде

В `subscription-checker.ts` создать заглушку:
```typescript
async function checkMaxSubscription(maxUserId: bigint | null): Promise<boolean | null> {
  // Фаза 1: всегда возвращаем null (проверка на доверии)
  if (!maxUserId) return null;
  
  // TODO Фаза 2: реальная проверка через MAX API
  // const response = await fetch(`${MAX_API}/chats/${MAX_CHANNEL_ID}/members`, {
  //   headers: { Authorization: MAX_BOT_TOKEN }
  // });
  // return response включает maxUserId
  
  return null;
}
```

---

## 4. VK OAuth Callback сервер

Отдельный минимальный HTTP-сервер для обработки VK OAuth redirect.

```typescript
// src/server/vk-callback.ts
// Запускается на порту 3001, проксируется через nginx на HTTPS-домен
// Единственный роут: GET /vk/callback?code=...&state=...

// Логика:
// 1. Валидировать state (найти в БД, проверить срок)
// 2. Обменять code на access_token
// 3. Извлечь vk_user_id
// 4. Сохранить в БД (обновить users.vk_id)
// 5. Проверить подписку groups.isMember
// 6. Отправить сообщение пользователю в Telegram-бот
// 7. Показать страницу "Можешь вернуться в Telegram"
```

**Альтернатива без домена:** Если нет возможности настроить HTTPS-домен для callback, можно использовать только метод "ссылка ВК от пользователя" (без OAuth). Это упрощает инфраструктуру, но чуть менее удобно для пользователя.
