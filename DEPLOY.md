# Dodo Promo Bot — DEPLOY.md

## Деплой на Beget VPS

### Требования

- Node.js 20+ (уже установлен на VPS)
- PostgreSQL (уже есть, БД `faramirai`)
- PM2 (уже установлен)
- Домен с HTTPS (для VK OAuth callback) — можно использовать поддомен от основного

### 1. Клонировать проект

```bash
cd /home/user/projects
git clone git@github.com:faramirai/dodo-promo-bot.git
cd dodo-promo-bot
```

### 2. Установить зависимости

```bash
npm install
```

### 3. Создать .env

```bash
cp .env.example .env
nano .env
# Заполнить все переменные (см. .env.example)
```

### 4. Инициализировать базу данных

```bash
# Выполнить SCHEMA.sql
psql -U faramirai -d faramirai -f SCHEMA.sql
```

Или через Drizzle миграции:
```bash
npx drizzle-kit push
```

### 5. Собрать TypeScript

```bash
npm run build
```

### 6. Запустить через PM2

```bash
pm2 start ecosystem.config.js
pm2 save
```

### ecosystem.config.js

```javascript
module.exports = {
  apps: [
    {
      name: 'dodo-promo-bot',
      script: 'dist/index.js',
      cwd: '/home/user/projects/dodo-promo-bot',
      env: {
        NODE_ENV: 'production'
      },
      // Автоперезапуск при падении
      max_restarts: 10,
      restart_delay: 5000,
      // Логи
      error_file: './logs/error.log',
      out_file: './logs/out.log',
      log_date_format: 'YYYY-MM-DD HH:mm:ss',
      // Мониторинг памяти
      max_memory_restart: '200M'
    },
    {
      // Мини-сервер для VK OAuth callback
      name: 'dodo-vk-callback',
      script: 'dist/server/vk-callback.js',
      cwd: '/home/user/projects/dodo-promo-bot',
      env: {
        NODE_ENV: 'production',
        PORT: 3001
      },
      max_restarts: 10,
      restart_delay: 5000,
      error_file: './logs/vk-callback-error.log',
      out_file: './logs/vk-callback-out.log',
      log_date_format: 'YYYY-MM-DD HH:mm:ss'
    }
  ]
};
```

### 7. Настроить nginx (для VK OAuth)

```nginx
server {
    listen 443 ssl;
    server_name dodo-bot.faramirai.ru;

    ssl_certificate /path/to/cert.pem;
    ssl_certificate_key /path/to/key.pem;

    # VK OAuth callback
    location /vk/ {
        proxy_pass http://127.0.0.1:3001;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }
}
```

### 8. Настроить бота в Telegram

1. Создать бота через @BotFather
2. Получить токен → вписать в `.env`
3. Установить команды:
```
/start - Получить промокод
/help - Помощь
/admin - Панель администратора
```
4. Добавить бота **администратором** в Telegram-канал Додо Ставрополь

### 9. Настроить VK-приложение

1. Зайти на https://id.vk.com/about/business/go
2. Создать веб-приложение
3. Redirect URI: `https://dodo-bot.faramirai.ru/vk/callback`
4. Включить scope: `groups`
5. Получить App ID и Secret → вписать в `.env`
6. В настройках VK-приложения: состояние = "Включено"

### Обновление

```bash
cd /home/user/projects/dodo-promo-bot
git pull
npm install
npm run build
pm2 restart dodo-promo-bot dodo-vk-callback
```

### Мониторинг

```bash
pm2 status                    # Статус процессов
pm2 logs dodo-promo-bot       # Логи бота
pm2 logs dodo-vk-callback     # Логи VK callback
pm2 monit                     # Мониторинг в реальном времени
```

### Бэкапы БД

БД `faramirai` уже бэкапится в рамках общей инфраструктуры FaraMirAI. Дополнительно можно добавить в CRON:

```bash
# Ежедневный бэкап схемы dodo
0 3 * * * pg_dump -U faramirai -d faramirai -n dodo > /home/user/backups/dodo_$(date +\%Y\%m\%d).sql
```
