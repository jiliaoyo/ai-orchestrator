import { EventEmitter } from 'events';
import { WebSocketServer } from 'ws';
import { createServer } from 'http';
import { readFileSync, existsSync } from 'fs';
import { resolve, extname } from 'path';
import { fileURLToPath } from 'url';
import { createNamedLogger } from '../utils/logger.js';
import { selfSupervisor } from './supervisor.js';
import { agentManager } from '../agents/index.js';
import { qualityChecker } from './quality.js';

const __dirname = resolve(dirname(fileURLToPath(import.meta.url)), '../../public');

class Monitor extends EventEmitter {
  constructor(options = {}) {
    super();
    this.logger = createNamedLogger('monitor');
    this.port = options.port || 9876;
    this.server = null;
    this.wss = null;
    this.clients = new Set();
    this.metrics = {
      startTime: null,
      events: [],
      errors: []
    };
    this.mimeTypes = {
      '.html': 'text/html',
      '.css': 'text/css',
      '.js': 'application/javascript',
      '.json': 'application/json',
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.gif': 'image/gif',
      '.svg': 'image/svg+xml',
      '.ico': 'image/x-icon'
    };
  }

  start() {
    this.server = createServer((req, res) => this.handleRequest(req, res));
    
    this.wss = new WebSocketServer({ 
      server: this.server,
      path: '/ws'
    });

    this.wss.on('connection', (ws) => {
      this.logger.info('Client connected to monitor');
      this.clients.add(ws);

      ws.send(JSON.stringify({
        type: 'init',
        data: this.getStatus()
      }));

      ws.on('close', () => {
        this.clients.delete(ws);
        this.logger.info('Client disconnected from monitor');
      });

      ws.on('message', (message) => {
        this.handleMessage(ws, message);
      });
    });

    this.server.listen(this.port, () => {
      this.logger.info(`Monitor server started at http://localhost:${this.port}`);
    });

    this.setupEventForwarding();
    this.metrics.startTime = Date.now();
  }

  handleRequest(req, res) {
    const url = req.url.split('?')[0];
    
    if (url === '/api/status') {
      this.sendJson(res, this.getStatus());
      return;
    }
    
    if (url === '/api/health') {
      this.sendJson(res, { status: 'ok', timestamp: Date.now() });
      return;
    }
    
    let filePath = url === '/' ? '/index.html' : url;
    filePath = resolve(__dirname, filePath.startsWith('/') ? filePath.substring(1) : filePath);
    
    const ext = extname(filePath);
    const contentType = this.mimeTypes[ext] || 'application/octet-stream';
    
    try {
      if (existsSync(filePath)) {
        const content = readFileSync(filePath);
        res.writeHead(200, { 'Content-Type': contentType });
        res.end(content);
      } else {
        res.writeHead(404, { 'Content-Type': 'text/html' });
        res.end('<h1>404 Not Found</h1>');
      }
    } catch (error) {
      res.writeHead(500, { 'Content-Type': 'text/html' });
      res.end(`<h1>500 Internal Server Error</h1><p>${error.message}</p>`);
    }
  }

  sendJson(res, data) {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(data));
  }

  setupEventForwarding() {
    selfSupervisor.on('task:started', (task) => {
      this.broadcast('task:started', task);
      this.recordEvent('task_started', task);
    });

    selfSupervisor.on('task:success', (task) => {
      this.broadcast('task:success', task);
      this.recordEvent('task_success', task);
    });

    selfSupervisor.on('task:needs_followup', (task) => {
      this.broadcast('task:needs_followup', task);
      this.recordEvent('task_followup', task);
    });

    selfSupervisor.on('supervisor:stopped', (data) => {
      this.broadcast('supervisor:stopped', data);
    });

    selfSupervisor.on('loop:completed', (data) => {
      this.broadcast('loop:completed', data);
      this.recordEvent('loop_completed', data);
    });
  }

  handleMessage(ws, message) {
    try {
      const { type, data } = JSON.parse(message);

      switch (type) {
        case 'status':
          ws.send(JSON.stringify({
            type: 'status',
            data: this.getStatus()
          }));
          break;

        case 'start':
          selfSupervisor.start();
          break;

        case 'pause':
          selfSupervisor.pause();
          break;

        case 'resume':
          selfSupervisor.resume();
          break;

        case 'stop':
          selfSupervisor.stop();
          break;

        case 'add_task':
          const taskId = selfSupervisor.addManualTask(data);
          ws.send(JSON.stringify({
            type: 'task_added',
            data: { taskId }
          }));
          break;

        case 'history':
          ws.send(JSON.stringify({
            type: 'history',
            data: selfSupervisor.getHistory(data?.limit || 100)
          }));
          break;

        default:
          this.logger.warn(`Unknown message type: ${type}`);
      }
    } catch (error) {
      this.logger.error(`Failed to handle message: ${error.message}`);
    }
  }

  broadcast(type, data) {
    const message = JSON.stringify({ type, data });
    
    for (const client of this.clients) {
      if (client.readyState === 1) {
        client.send(message);
      }
    }
  }

  recordEvent(type, data) {
    this.metrics.events.push({
      timestamp: Date.now(),
      type,
      data
    });

    if (this.metrics.events.length > 1000) {
      this.metrics.events = this.metrics.events.slice(-500);
    }
  }

  recordError(error) {
    this.metrics.errors.push({
      timestamp: Date.now(),
      error: error.message,
      stack: error.stack
    });

    if (this.metrics.errors.length > 100) {
      this.metrics.errors = this.metrics.errors.slice(-50);
    }
  }

  getStatus() {
    return {
      supervisor: selfSupervisor.getStatus(),
      agents: agentManager.getStatus(),
      quality: qualityChecker.getSummary(),
      monitor: {
        uptime: this.metrics.startTime ? Date.now() - this.metrics.startTime : 0,
        clients: this.clients.size,
        eventCount: this.metrics.events.length,
        errorCount: this.metrics.errors.length
      }
    };
  }

  stop() {
    if (this.wss) {
      this.wss.close();
    }
    if (this.server) {
      this.server.close();
    }
    this.logger.info('Monitor server stopped');
  }
}

function dirname(path) {
  return path.substring(0, Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')));
}

export const monitor = new Monitor();
export default Monitor;
