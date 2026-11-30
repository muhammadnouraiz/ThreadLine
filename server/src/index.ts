import { env } from './config.js';
import { createApp } from './app.js';

const app = createApp();

app.listen(env.port, () => {
  console.log(`Threadline API listening on http://localhost:${env.port}`);
});
