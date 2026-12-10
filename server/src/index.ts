import { env } from './config.js';
import { createApp } from './app.js';

const app = createApp();

const server = app.listen(env.port, () => {
  console.log(`Threadline API listening on http://localhost:${env.port}`);
});

server.on('error', (err: NodeJS.ErrnoException) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`Port ${env.port} is already in use. Is Threadline already running? Stop it or set PORT in .env.`);
  } else {
    console.error(err);
  }
  process.exit(1);
});
