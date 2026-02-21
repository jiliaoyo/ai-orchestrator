import winston from 'winston';
import { resolve } from 'path';
import config from '../config/index.js';

const logFormat = winston.format.combine(
  winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
  winston.format.errors({ stack: true }),
  winston.format.printf(({ level, message, timestamp, stack, ...metadata }) => {
    let log = `[${timestamp}] [${level.toUpperCase()}]: ${message}`;
    
    if (Object.keys(metadata).length > 0) {
      log += ` ${JSON.stringify(metadata)}`;
    }
    
    if (stack) {
      log += `\n${stack}`;
    }
    
    return log;
  })
);

const consoleFormat = winston.format.combine(
  winston.format.colorize(),
  winston.format.timestamp({ format: 'HH:mm:ss' }),
  winston.format.printf(({ level, message, timestamp, ...metadata }) => {
    const metaStr = Object.keys(metadata).length > 0 ? ` ${JSON.stringify(metadata)}` : '';
    return `[${timestamp}] ${level}: ${message}${metaStr}`;
  })
);

function createLogger(name) {
  const transports = [
    new winston.transports.Console({
      format: consoleFormat,
      level: config.logging.level
    })
  ];

  if (config.logging.file) {
    transports.push(
      new winston.transports.File({
        filename: resolve(process.cwd(), config.logging.file),
        format: logFormat,
        maxsize: parseSize(config.logging.maxSize),
        maxFiles: config.logging.maxFiles,
        tailable: true
      })
    );
  }

  return winston.createLogger({
    defaultMeta: { service: name },
    transports
  });
}

function parseSize(sizeStr) {
  const units = {
    k: 1024,
    m: 1024 * 1024,
    g: 1024 * 1024 * 1024
  };
  
  const match = sizeStr.toLowerCase().match(/^(\d+)([kmg]?)$/);
  if (!match) return 10 * 1024 * 1024;
  
  const size = parseInt(match[1], 10);
  const unit = match[2] || '';
  
  return size * (units[unit] || 1);
}

export const logger = createLogger('orchestrator');
export const createNamedLogger = createLogger;

export default logger;
