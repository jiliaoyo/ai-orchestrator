import { createNamedLogger } from '../utils/logger.js';
import { selfSupervisor } from './supervisor.js';
import { agentManager } from '../agents/index.js';
import { qualityChecker } from './quality.js';
import { monitor } from './monitor.js';
import config from '../config/index.js';

class Orchestrator {
  constructor() {
    this.logger = createNamedLogger('orchestrator');
    this.isInitialized = false;
  }

  async initialize() {
    this.logger.info('Initializing AI Orchestrator...');
    this.logger.info(`Project path: ${config.orchestrator.projectPath}`);
    this.logger.info(`Max iterations: ${config.orchestrator.maxIterations}`);
    this.logger.info(`Production branch: ${config.orchestrator.productionBranch}`);

    await this.healthCheck();

    this.isInitialized = true;
    this.logger.info('Orchestrator initialized successfully');
  }

  async healthCheck() {
    this.logger.info('Running health check...');

    const agentHealth = await agentManager.healthCheckAll();
    
    for (const check of agentHealth) {
      if (check.available) {
        this.logger.info(`Agent '${check.name}' is available`);
      } else {
        this.logger.warn(`Agent '${check.name}' is not available: ${check.command}`);
      }
    }

    const gitStatus = await qualityChecker.checkGitStatus();
    this.logger.info(`Git status: ${gitStatus.clean ? 'clean' : `${gitStatus.changes?.length || 0} changes`}`);

    const branchInfo = await qualityChecker.checkBranch();
    this.logger.info(`Current branch: ${branchInfo.branch}${branchInfo.isProduction ? ' (production)' : ''}`);

    return {
      agents: agentHealth,
      git: gitStatus,
      branch: branchInfo
    };
  }

  async start() {
    if (!this.isInitialized) {
      await this.initialize();
    }

    this.logger.info('Starting orchestrator...');
    
    monitor.start();
    
    await selfSupervisor.start();
  }

  async stop() {
    this.logger.info('Stopping orchestrator...');
    
    selfSupervisor.stop();
    monitor.stop();
    agentManager.stopAll();
    
    this.logger.info('Orchestrator stopped');
  }

  getStatus() {
    return {
      initialized: this.isInitialized,
      config: {
        projectPath: config.orchestrator.projectPath,
        maxIterations: config.orchestrator.maxIterations,
        productionBranch: config.orchestrator.productionBranch
      },
      supervisor: selfSupervisor.getStatus(),
      agents: agentManager.getStatus(),
      quality: qualityChecker.getSummary()
    };
  }

  async runOnce() {
    if (!this.isInitialized) {
      await this.initialize();
    }

    this.logger.info('Running single iteration...');

    const qualityResult = await qualityChecker.runAll();
    
    return {
      quality: qualityResult.summary,
      productionReady: qualityChecker.isProductionReady()
    };
  }

  async addTask(task) {
    return selfSupervisor.addManualTask(task);
  }

  pause() {
    selfSupervisor.pause();
  }

  resume() {
    selfSupervisor.resume();
  }
}

export const orchestrator = new Orchestrator();
export default Orchestrator;
