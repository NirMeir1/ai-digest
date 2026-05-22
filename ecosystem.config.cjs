module.exports = {
  apps: [
    {
      name: 'ai-digest',
      script: 'index.js',
      interpreter: 'node',
      autorestart: true,
      max_memory_restart: '300M',
      cron_restart: '0 7 * * *',
      env: {
        NODE_ENV: 'production',
        TZ: 'Asia/Jerusalem'
      }
    }
  ]
};
