import http from 'http';

import cors from 'cors';
import dotenv from 'dotenv';
import express, { Request, Response } from 'express';
import helmet from 'helmet';

dotenv.config();

const app = express();
const port = parseInt(process.env.PORT || '4003', 10);

app.use(helmet());
app.use(cors());
app.use(express.json());

app.get('/health', (_req: Request, res: Response) => {
  res.status(200).json({
    status: 'healthy',
    service: 'event-service',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
  });
});

const server = http.createServer(app);

if (process.env.NODE_ENV !== 'test') {
  server.listen(port, () => {
    // eslint-disable-next-line no-console
    console.log(`[Event-Service] Running on port ${port}`);
  });
}

export default app;
