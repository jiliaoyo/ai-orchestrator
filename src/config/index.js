import { readFileSync, existsSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import YAML from 'yaml';

const __dirname = dirname(fileURLToPath(import.meta.url));

dotenv.config();

const defaultConfig = {
  orchestrator: {
    name: 'AI Orchestrator',
    version: '1.0.0',
    maxIterations: 1000,
    checkInterval: 60000,
    productionBranch: 'main',
    targetEnvironment: 'production'
  },
  agents: {
    claude: {
      enabled: true,
      command: 'claude',
      args: ['--dangerously-skip-permissions'],
      timeout: 300000,
      maxRetries: 3,
      priority: 1
    },
    codex: {
      enabled: true,
      command: 'codex',
      args: ['--full-auto'],
      timeout: 300000,
      maxRetries: 3,
      priority: 2
    },
    opencode: {
      enabled: true,
      command: 'opencode',
      args: ['--auto'],
      timeout: 300000,
      maxRetries: 3,
      priority: 3
    }
  },
  quality: {
    testCommand: 'npm test',
    buildCommand: 'npm run build',
    lintCommand: 'npm run lint',
    coverageThreshold: 80,
    requiredPasses: 2
  },
  selfSupervision: {
    enabled: true,
    evaluationInterval: 300000,
    maxConcurrentTasks: 3,
    retryDelay: 60000,
    stopOnProduction: false
  },
  logging: {
    level: 'info',
    file: 'logs/orchestrator.log',
    maxSize: '10m',
    maxFiles: 5
  }
};

function loadConfig() {
  const configPath = resolve(process.cwd(), 'config.yaml');
  
  if (existsSync(configPath)) {
    try {
      const fileContent = readFileSync(configPath, 'utf8');
      const yamlConfig = YAML.parse(fileContent);
      return deepMerge(defaultConfig, yamlConfig);
    } catch (error) {
      console.warn(`Failed to load config.yaml: ${error.message}, using defaults`);
    }
  }
  
  return defaultConfig;
}

function deepMerge(target, source) {
  const result = { ...target };
  
  for (const key in source) {
    if (source[key] && typeof source[key] === 'object' && !Array.isArray(source[key])) {
      result[key] = deepMerge(target[key] || {}, source[key]);
    } else {
      result[key] = source[key];
    }
  }
  
  return result;
}

function getEnvOverrides() {
  return {
    projectPath: process.env.ORCHESTRATOR_PROJECT_PATH || process.cwd(),
    maxIterations: process.env.ORCHESTRATOR_MAX_ITERATIONS 
      ? parseInt(process.env.ORCHESTRATOR_MAX_ITERATIONS, 10) 
      : undefined,
    checkInterval: process.env.ORCHESTRATOR_CHECK_INTERVAL 
      ? parseInt(process.env.ORCHESTRATOR_CHECK_INTERVAL, 10) 
      : undefined,
    productionBranch: process.env.ORCHESTRATOR_PRODUCTION_BRANCH
  };
}

export const config = loadConfig();
export const envConfig = getEnvOverrides();
export const mergedConfig = deepMerge(config, { orchestrator: envConfig });

export default mergedConfig;
