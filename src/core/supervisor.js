import { EventEmitter } from 'events';
import { createNamedLogger } from '../utils/logger.js';
import { agentManager } from '../agents/index.js';
import { qualityChecker } from './quality.js';
import TaskQueue from './queue.js';
import config from '../config/index.js';

class SelfSupervisor extends EventEmitter {
  constructor() {
    super();
    this.logger = createNamedLogger('supervisor');
    this.queue = new TaskQueue({
      maxConcurrent: config.selfSupervision.maxConcurrentTasks
    });
    
    this.iteration = 0;
    this.maxIterations = config.orchestrator.maxIterations;
    this.isRunning = false;
    this.isPaused = false;
    this.currentTask = null;
    this.history = [];
    this.startTime = null;
    
    this.setupQueueListeners();
  }

  setupQueueListeners() {
    this.queue.on('task:completed', (task) => {
      this.logger.info(`Task ${task.id} completed successfully`);
      this.evaluateResult(task);
    });

    this.queue.on('task:failed', (task) => {
      this.logger.error(`Task ${task.id} failed: ${task.error}`);
      this.handleFailure(task);
    });

    this.queue.on('task:retry', (task) => {
      this.logger.warn(`Task ${task.id} being retried`);
    });
  }

  async start() {
    if (this.isRunning) {
      this.logger.warn('Supervisor is already running');
      return;
    }

    this.isRunning = true;
    this.startTime = Date.now();
    this.logger.info('Starting self-supervised improvement loop');

    await this.runLoop();
  }

  async runLoop() {
    while (this.isRunning && this.iteration < this.maxIterations) {
      if (this.isPaused) {
        await this.sleep(1000);
        continue;
      }

      this.iteration++;
      this.logger.info(`=== Iteration ${this.iteration}/${this.maxIterations} ===`);

      try {
        await this.runIteration();
      } catch (error) {
        this.logger.error(`Iteration ${this.iteration} failed: ${error.message}`);
        this.recordHistory('iteration_error', { error: error.message });
      }

      if (config.selfSupervision.stopOnProduction) {
        const branchInfo = await qualityChecker.checkBranch();
        if (branchInfo.isProduction) {
          this.logger.info('Production branch reached, stopping loop');
          break;
        }
      }

      await this.sleep(config.orchestrator.checkInterval);
    }

    this.isRunning = false;
    this.logger.info('Self-supervised loop completed');
    this.emit('loop:completed', {
      iterations: this.iteration,
      duration: Date.now() - this.startTime
    });
  }

  async runIteration() {
    const qualityResult = await qualityChecker.runAll();
    
    this.recordHistory('quality_check', qualityResult.summary);

    if (qualityResult.summary.allPassed) {
      this.logger.info('All quality checks passed, checking for improvements...');
      await this.lookForImprovements();
    } else {
      this.logger.info('Quality checks failed, generating fix tasks...');
      await this.generateFixTasks(qualityResult);
    }

    await this.processQueue();

    const gitStatus = await qualityChecker.checkGitStatus();
    if (!gitStatus.clean) {
      this.logger.info(`Found ${gitStatus.changes.length} uncommitted changes`);
      await this.handleChanges(gitStatus.changes);
    }
  }

  async lookForImprovements() {
    const improvementTasks = [
      {
        type: 'improvement',
        priority: 'low',
        prompt: 'Analyze the codebase for potential improvements:\n1. Code duplication that could be refactored\n2. Missing error handling\n3. Performance optimizations\n4. Missing documentation\n5. Test coverage gaps\n\nImplement any improvements found.',
        agent: 'claude'
      },
      {
        type: 'documentation',
        priority: 'low',
        prompt: 'Check and improve documentation. Add missing JSDoc comments, update README if needed, and ensure API documentation is complete.',
        agent: 'opencode'
      },
      {
        type: 'tests',
        priority: 'medium',
        prompt: 'Analyze test coverage and add missing tests for uncovered code paths. Focus on edge cases and error scenarios.',
        agent: 'codex'
      }
    ];

    for (const task of improvementTasks) {
      this.queue.add(task);
    }
  }

  async generateFixTasks(qualityResult) {
    const { tests, build, lint } = qualityResult.results;

    if (!tests?.success) {
      this.queue.add({
        type: 'fix',
        priority: 'high',
        prompt: `Fix failing tests. Test output:\n${tests?.errors || tests?.output}`,
        agent: 'claude'
      });
    }

    if (!build?.success) {
      this.queue.add({
        type: 'fix',
        priority: 'high',
        prompt: `Fix build errors:\n${build?.errors || build?.output}`,
        agent: 'codex'
      });
    }

    if (!lint?.success) {
      this.queue.add({
        type: 'fix',
        priority: 'medium',
        prompt: `Fix linting issues:\n${lint?.errors || lint?.output}`,
        agent: 'opencode'
      });
    }
  }

  async processQueue() {
    const pending = this.queue.getPending();
    
    if (pending.length === 0) {
      this.logger.debug('No pending tasks in queue');
      return;
    }

    this.logger.info(`Processing ${pending.length} pending tasks`);

    for (const task of pending.slice(0, config.selfSupervision.maxConcurrentTasks)) {
      await this.executeTask(task);
    }
  }

  async executeTask(task) {
    const agent = task.agent || 'claude';
    
    this.currentTask = task;
    this.emit('task:started', task);

    try {
      const result = await agentManager.executeWithAgent(agent, task, {
        cwd: config.orchestrator.projectPath
      });

      if (result.success) {
        this.queue.complete(task.id, result);
      } else {
        this.queue.fail(task.id, result.error || result.stderr);
      }
    } catch (error) {
      this.queue.fail(task.id, error.message);
    } finally {
      this.currentTask = null;
    }
  }

  async evaluateResult(task) {
    const qualityResult = await qualityChecker.runAll();
    
    this.recordHistory('task_evaluation', {
      taskId: task.id,
      qualityPassed: qualityResult.summary.allPassed
    });

    if (qualityResult.summary.allPassed) {
      this.logger.info(`Task ${task.id} resulted in passing quality checks`);
      this.emit('task:success', task);
    } else {
      this.logger.warn(`Task ${task.id} resulted in failing quality checks, may need follow-up`);
      this.emit('task:needs_followup', task);
    }
  }

  async handleFailure(task) {
    this.logger.warn(`Handling failure for task ${task.id}`);
    
    if (task.retries >= task.maxRetries) {
      this.queue.add({
        type: 'investigation',
        priority: 'high',
        prompt: `Investigate and fix the persistent failure of task ${task.id}:\nError: ${task.error}\n\nProvide a detailed analysis and alternative approach.`,
        agent: 'claude'
      });
    }
  }

  async handleChanges(changes) {
    this.logger.info('Analyzing changes for quality...');
    
    const qualityResult = await qualityChecker.runAll();
    
    if (qualityResult.summary.allPassed) {
      this.logger.info('Changes pass all quality checks');
      this.emit('changes:validated', changes);
    } else {
      this.logger.warn('Changes introduced quality issues, generating fix tasks');
      await this.generateFixTasks(qualityResult);
    }
  }

  recordHistory(type, data) {
    this.history.push({
      timestamp: Date.now(),
      iteration: this.iteration,
      type,
      data
    });
  }

  pause() {
    this.isPaused = true;
    this.logger.info('Supervisor paused');
    this.emit('supervisor:paused');
  }

  resume() {
    this.isPaused = false;
    this.logger.info('Supervisor resumed');
    this.emit('supervisor:resumed');
  }

  stop() {
    this.isRunning = false;
    this.logger.info('Supervisor stopped');
    this.emit('supervisor:stopped', {
      iterations: this.iteration,
      duration: this.startTime ? Date.now() - this.startTime : 0
    });
  }

  getStatus() {
    return {
      isRunning: this.isRunning,
      isPaused: this.isPaused,
      iteration: this.iteration,
      maxIterations: this.maxIterations,
      currentTask: this.currentTask?.id || null,
      queueStats: this.queue.getStats(),
      startTime: this.startTime,
      uptime: this.startTime ? Date.now() - this.startTime : 0,
      historyCount: this.history.length
    };
  }

  getHistory(limit = 100) {
    return this.history.slice(-limit);
  }

  sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  addManualTask(task) {
    return this.queue.add(task);
  }

  getQueueStats() {
    return this.queue.getStats();
  }
}

export const selfSupervisor = new SelfSupervisor();
export default SelfSupervisor;
