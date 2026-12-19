// PM2 process file — run from the repo root on the Lightsail instance:
//   pm2 start deploy/ecosystem.config.cjs && pm2 save
module.exports = {
  apps: [
    {
      name: 'bourani-api',
      cwd: './backend',
      script: 'src/server.js',
      instances: 1,
      exec_mode: 'fork',
      env: { NODE_ENV: 'production' },
      max_memory_restart: '400M',
      time: true,
    },
    {
      // Only if the frontend is hosted on the same Lightsail instance.
      // Uses the Next.js standalone build (frontend/.next/standalone).
      name: 'bourani-web',
      cwd: './frontend/.next/standalone',
      script: 'server.js',
      env: { NODE_ENV: 'production', PORT: 3000, HOSTNAME: '127.0.0.1' },
      max_memory_restart: '400M',
      time: true,
    },
  ],
};
