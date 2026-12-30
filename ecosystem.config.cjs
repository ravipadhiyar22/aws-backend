module.exports = {
  apps: [
    {
      name: 'awsdeploye-backend',
      script: 'dist/index.js',
      instances: 1,
      autorestart: true,
      watch: false,
      max_memory_restart: '300M',
      kill_timeout: 5000,
    },
  ],
};
  