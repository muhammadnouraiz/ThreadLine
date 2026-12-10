// Vercel serverless entry: the whole Express API (built to server/dist by `npm run build`).
import { createApp } from '../server/dist/app.js';

export default createApp();
