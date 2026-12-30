import express from 'express';
import crypto from 'crypto';
import http from 'http';
import os from 'os';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { initializeDatabase } from './db/initDb.js';
import { checkDbHealth } from './config/db.js';
import { requireAuth } from './middleware/auth.js';
import authRoutes from './routes/authRoutes.js';
import dashboardRoutes from './routes/dashboardRoutes.js';
import userRoutes from './routes/userRoutes.js';
import projectRoutes from './routes/projectRoutes.js';
import attendanceRoutes from './routes/attendanceRoutes.js';
import leaveRoutes from './routes/leaveRoutes.js';
import holidayRoutes from './routes/holidayRoutes.js';
import reportRoutes from './routes/reportRoutes.js';
import searchRoutes from './routes/searchRoutes.js';
import settingsRoutes from './routes/settingsRoutes.js';
import updatesRoutes from './routes/updatesRoutes.js';
import avatarRoutes from './routes/avatarRoutes.js';
import orgTreeRoutes from './routes/orgTreeRoutes.js';
import regularizationRoutes from './routes/regularizationRoutes.js';
import dprRoutes from './routes/dprRoutes.js';
import activityRoutes from './routes/activityRoutes.js';
import notificationRoutes from './routes/notificationRoutes.js';
import communicationRoutes, { startScheduledMessageWorker } from './routes/communicationRoutes.js';
import taskRoutes from './routes/taskRoutes.js';
import { initCommunicationSocket } from './socket/communicationSocket.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const app = express();
const httpServer = http.createServer(app);
httpServer.keepAliveTimeout = 65000;
httpServer.headersTimeout = 66000;
httpServer.requestTimeout = 120000;

const HOST = process.env.HOST || '::';
const PORT = Number(process.env.PORT || 4050);

const allowedCorsOrigins = (process.env.CORS_ORIGINS || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

app.use(helmet({ crossOriginResourcePolicy: false }));
app.use(
  cors({
    origin: (origin, cb) => {
      // Allow Electron file:// desktop clients (no origin or 'null') and approved origins
      if (!origin || origin === 'null' || allowedCorsOrigins.length === 0) {
        return cb(null, true);
      }
      if (allowedCorsOrigins.includes(origin)) {
        return cb(null, true);
      }
      return cb(new Error('CORS origin not allowed by server configuration.'));
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  })
);
app.use(express.json({ limit: '5mb' }));
app.use(morgan('dev'));

// Safe per-request diagnostic timing middleware (never logs tokens, passwords, or bodies)
app.use((req, res, next) => {
  const reqId = crypto.randomUUID().slice(0, 8);
  const startNs = process.hrtime.bigint();
  req.requestId = reqId;
  res.setHeader('X-Request-Id', reqId);

  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - startNs) / 1e6;
    if (res.statusCode >= 500 || durationMs >= 1000) {
      console.warn(
        `[APIDiag] reqId=${reqId} method=${req.method} path=${req.originalUrl?.split('?')[0]} status=${res.statusCode} duration=${durationMs.toFixed(1)}ms`
      );
    }
  });
  next();
});

// Lightweight public health check (no database credentials or internals exposed)
app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'AttendFlow',
    timestamp: new Date().toISOString(),
  });
});

// Protected database readiness check
app.get('/api/health/ready', requireAuth, async (_req, res) => {
  const dbAlive = await checkDbHealth();
  if (!dbAlive) {
    return res.status(503).json({
      status: 'degraded',
      service: 'AttendFlow',
      error: 'Database unavailable.',
      database: { connected: false },
      timestamp: new Date().toISOString(),
    });
  }
  res.json({
    status: 'ok',
    service: 'AttendFlow',
    database: { connected: true },
    timestamp: new Date().toISOString(),
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/users', userRoutes);
app.use('/api/projects', projectRoutes);
app.use('/api/attendance', attendanceRoutes);
app.use('/api/leaves', leaveRoutes);
app.use('/api/holidays', holidayRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/communication/tasks', taskRoutes);
app.use('/api/communication', communicationRoutes);
app.use('/api/search', searchRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/updates', updatesRoutes);
app.use('/api/avatars', avatarRoutes);
app.use('/api/org-tree', orgTreeRoutes);
app.use('/api/regularizations', regularizationRoutes);
app.use('/api/dpr', dprRoutes);
app.use('/api/activities', activityRoutes);
app.use('/api/notifications', notificationRoutes);

app.use((err, _req, res, _next) => {
  console.error('[API Error]', err);
  res.status(500).json({ error: err.message || 'Internal Server Error' });
});

initializeDatabase()
  .then(() => {
    const startListen = (bindHost) => {
      httpServer.listen({ port: PORT, host: bindHost, ipv6Only: false }, () => {
        console.log(`[API] Attendance Management Backend listening on http://${bindHost === '::' ? '0.0.0.0' : bindHost}:${PORT}`);
        const ifaces = os.networkInterfaces();
        const lanIps = [];
        for (const list of Object.values(ifaces)) {
          for (const iface of list || []) {
            if (iface.family === 'IPv4' && !iface.internal) {
              lanIps.push(iface.address);
            }
          }
        }
        if (lanIps.length > 0) {
          console.log(`[API] LAN Desktop Endpoint(s): ${lanIps.map((ip) => `http://${ip}:${PORT}/api`).join(', ')}`);
        }
      });
    };

    httpServer.on('error', (err) => {
      if ((err?.code === 'EAFNOSUPPORT' || err?.code === 'EADDRNOTAVAIL') && HOST === '::') {
        console.warn('[API] Dual-stack IPv6 unavailable; falling back to 0.0.0.0');
        startListen('0.0.0.0');
        return;
      }
      if (err?.code === 'EADDRINUSE') {
        console.error(
          `[API] Port ${PORT} is already in use. Stop the existing backend process on port ${PORT} before running npm start.`
        );
      } else {
        console.error('[API] Server error:', err);
      }
      process.exit(1);
    });

    initCommunicationSocket(httpServer);
    startScheduledMessageWorker();
    startListen(HOST);
  })
  .catch((err) => {
    console.error('[API] Failed to start:', err);
    process.exit(1);
  });
