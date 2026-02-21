import { spawn } from 'child_process';
import { createNamedLogger } from '../utils/logger.js';

class BaseAgent {
  constructor(name, config) {
    this.name = name;
    this.config = config;
    this.logger = createNamedLogger(`agent:${name}`);
    this.isActive = false;
    this.currentProcess = null;
    this.lastOutput = null;
    this.lastError = null;
    this.executionCount = 0;
    this.successCount = 0;
    this.failureCount = 0;
  }

  async execute(task, options = {}) {
    if (!this.config.enabled) {
      this.logger.warn(`Agent ${this.name} is disabled`);
      return { success: false, error: 'Agent disabled' };
    }

    this.isActive = true;
    this.executionCount++;

    const timeout = options.timeout || this.config.timeout;
    const cwd = options.cwd || process.cwd();

    this.logger.info(`Starting execution for task: ${task.id || 'unknown'}`);

    return new Promise((resolve) => {
      const args = this.buildArgs(task, options);
      const startTime = Date.now();

      this.logger.debug(`Executing: ${this.config.command} ${args.join(' ')}`);

      const proc = spawn(this.config.command, args, {
        cwd,
        shell: true,
        env: { ...process.env, ...this.getEnvVars() },
        stdio: ['pipe', 'pipe', 'pipe']
      });

      this.currentProcess = proc;
      let stdout = '';
      let stderr = '';
      let timeoutId = null;

      if (timeout > 0) {
        timeoutId = setTimeout(() => {
          this.logger.warn(`Process timeout after ${timeout}ms`);
          proc.kill('SIGTERM');
          setTimeout(() => {
            if (proc.pid) proc.kill('SIGKILL');
          }, 5000);
        }, timeout);
      }

      proc.stdout.on('data', (data) => {
        const chunk = data.toString();
        stdout += chunk;
        this.logger.debug(`[${this.name} stdout]: ${chunk.trim()}`);
      });

      proc.stderr.on('data', (data) => {
        const chunk = data.toString();
        stderr += chunk;
        this.logger.debug(`[${this.name} stderr]: ${chunk.trim()}`);
      });

      proc.on('error', (error) => {
        if (timeoutId) clearTimeout(timeoutId);
        this.isActive = false;
        this.failureCount++;
        this.lastError = error.message;
        this.logger.error(`Process error: ${error.message}`);
        resolve({
          success: false,
          error: error.message,
          stdout,
          stderr,
          duration: Date.now() - startTime
        });
      });

      proc.on('close', (code) => {
        if (timeoutId) clearTimeout(timeoutId);
        this.isActive = false;
        this.currentProcess = null;
        const duration = Date.now() - startTime;

        this.lastOutput = stdout;

        if (code === 0) {
          this.successCount++;
          this.logger.info(`Execution completed successfully in ${duration}ms`);
          resolve({
            success: true,
            code,
            stdout,
            stderr,
            duration
          });
        } else {
          this.failureCount++;
          this.lastError = stderr || `Process exited with code ${code}`;
          this.logger.warn(`Execution failed with code ${code}`);
          resolve({
            success: false,
            code,
            stdout,
            stderr,
            duration
          });
        }
      });

      if (task.input) {
        try {
          proc.stdin.write(task.input);
          proc.stdin.end();
        } catch (e) {
          this.logger.warn(`Failed to write to stdin: ${e.message}`);
        }
      }
    });
  }

  buildArgs(task, options) {
    const args = [...this.config.args];
    
    if (task.prompt) {
      args.push('--prompt', task.prompt);
    }
    
    if (task.file) {
      args.push('--file', task.file);
    }

    return args;
  }

  getEnvVars() {
    return {};
  }

  stop() {
    if (this.currentProcess) {
      this.logger.info(`Stopping agent ${this.name}`);
      this.currentProcess.kill('SIGTERM');
      return true;
    }
    return false;
  }

  getStatus() {
    return {
      name: this.name,
      enabled: this.config.enabled,
      active: this.isActive,
      executions: this.executionCount,
      successes: this.successCount,
      failures: this.failureCount,
      successRate: this.executionCount > 0 
        ? (this.successCount / this.executionCount * 100).toFixed(2) + '%'
        : 'N/A',
      lastOutput: this.lastOutput?.substring(0, 500),
      lastError: this.lastError
    };
  }

  async healthCheck() {
    return new Promise((resolve) => {
      const proc = spawn(this.config.command, ['--version'], {
        shell: true,
        timeout: 5000
      });

      proc.on('close', (code) => {
        resolve({
          available: code === 0,
          command: this.config.command
        });
      });

      proc.on('error', () => {
        resolve({
          available: false,
          command: this.config.command
        });
      });
    });
  }
}

export default BaseAgent;
