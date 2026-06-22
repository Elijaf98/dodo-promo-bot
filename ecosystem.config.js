module.exports = {
  apps: [
    {
      name: 'dodo-promo-bot',
      script: 'dist/index.js',
      cwd: '/root/projects/dodo-promo-bot',
      env: {
        NODE_ENV: 'production',
      },
      max_restarts: 10,
      restart_delay: 5000,
      error_file: './logs/error.log',
      out_file: './logs/out.log',
      log_date_format: 'YYYY-MM-DD HH:mm:ss',
      max_memory_restart: '200M',
    },
  ],
};
