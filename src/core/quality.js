import { spawn } from 'child_process';
import { readFileSync, existsSync, writeFileSync, mkdirSync } from 'fs';
import { resolve, join, dirname } from 'path';
import { createNamedLogger } from '../utils/logger.js';
import config from '../config/index.js';

class QualityChecker {
  constructor() {
    this.logger = createNamedLogger('quality');
    this.results = [];
    this.currentRun = null;
  }

  async runCommand(command, cwd = process.cwd()) {
    return new Promise((resolveResult) => {
      this.logger.debug(`Running: ${command}`);
      
      const proc = spawn(command, [], {
        cwd,
        shell: true,
        stdio: ['pipe', 'pipe', 'pipe']
      });

      let stdout = '';
      let stderr = '';

      proc.stdout.on('data', (data) => {
        stdout += data.toString();
      });

      proc.stderr.on('data', (data) => {
        stderr += data.toString();
      });

      proc.on('close', (code) => {
        resolveResult({
          success: code === 0,
          code,
          stdout,
          stderr
        });
      });

      proc.on('error', (error) => {
        resolveResult({
          success: false,
          error: error.message,
          stdout,
          stderr
        });
      });
    });
  }

  async runTests() {
    this.logger.info('Running tests...');
    const command = config.quality.testCommand;
    
    const result = await this.runCommand(command);
    
    const testResult = {
      type: 'test',
      timestamp: Date.now(),
      success: result.success,
      output: result.stdout,
      errors: result.stderr,
      coverage: this.parseCoverage(result.stdout)
    };

    this.results.push(testResult);
    return testResult;
  }

  async runBuild() {
    this.logger.info('Running build...');
    const command = config.quality.buildCommand;
    
    const result = await this.runCommand(command);
    
    const buildResult = {
      type: 'build',
      timestamp: Date.now(),
      success: result.success,
      output: result.stdout,
      errors: result.stderr
    };

    this.results.push(buildResult);
    return buildResult;
  }

  async runLint() {
    this.logger.info('Running lint...');
    const command = config.quality.lintCommand;
    
    const result = await this.runCommand(command);
    
    const lintResult = {
      type: 'lint',
      timestamp: Date.now(),
      success: result.success,
      output: result.stdout,
      errors: result.stderr,
      issues: this.parseLintIssues(result.stdout + result.stderr)
    };

    this.results.push(lintResult);
    return lintResult;
  }

  async runAll() {
    this.logger.info('Running all quality checks...');
    this.currentRun = {
      startTime: Date.now(),
      results: {}
    };

    const results = await Promise.allSettled([
      this.runTests(),
      this.runBuild(),
      this.runLint()
    ]);

    this.currentRun.endTime = Date.now();
    this.currentRun.duration = this.currentRun.endTime - this.currentRun.startTime;

    const [testResult, buildResult, lintResult] = results.map(r => r.value);

    this.currentRun.results = {
      tests: testResult,
      build: buildResult,
      lint: lintResult
    };

    const allPassed = testResult?.success && buildResult?.success && lintResult?.success;
    const passCount = [testResult, buildResult, lintResult].filter(r => r?.success).length;

    this.currentRun.summary = {
      allPassed,
      passCount,
      totalCount: 3,
      passRate: (passCount / 3 * 100).toFixed(2) + '%'
    };

    this.logger.info(`Quality check completed: ${passCount}/3 passed`);
    
    return this.currentRun;
  }

  parseCoverage(output) {
    const coverageMatch = output.match(/All files\s+\|\s+([\d.]+)/);
    if (coverageMatch) {
      return parseFloat(coverageMatch[1]);
    }
    return null;
  }

  parseLintIssues(output) {
    const issues = [];
    const lines = output.split('\n');
    
    for (const line of lines) {
      const match = line.match(/^(.+?):(\d+):(\d+):\s+(.+?)\s+(.+)$/);
      if (match) {
        issues.push({
          file: match[1],
          line: parseInt(match[2], 10),
          column: parseInt(match[3], 10),
          severity: match[4],
          message: match[5]
        });
      }
    }
    
    return issues;
  }

  checkCoverageThreshold(coverage) {
    const threshold = config.quality.coverageThreshold;
    return coverage >= threshold;
  }

  getResults() {
    return this.results;
  }

  getLatestRun() {
    return this.currentRun;
  }

  getSummary() {
    if (!this.currentRun) return null;
    
    return {
      ...this.currentRun.summary,
      timestamp: this.currentRun.startTime,
      duration: this.currentRun.duration
    };
  }

  async checkGitStatus(cwd = process.cwd()) {
    const result = await this.runCommand('git status --porcelain', cwd);
    
    if (!result.success) {
      return { clean: false, error: result.stderr };
    }

    const changes = result.stdout
      .split('\n')
      .filter(line => line.trim())
      .map(line => ({
        status: line.substring(0, 2).trim(),
        file: line.substring(3)
      }));

    return {
      clean: changes.length === 0,
      changes
    };
  }

  async checkBranch(cwd = process.cwd()) {
    const result = await this.runCommand('git branch --show-current', cwd);
    
    return {
      branch: result.stdout.trim(),
      isProduction: result.stdout.trim() === config.orchestrator.productionBranch
    };
  }

  async getCommitHistory(count = 10, cwd = process.cwd()) {
    const result = await this.runCommand(
      `git log --oneline -n ${count}`,
      cwd
    );

    if (!result.success) return [];

    return result.stdout
      .split('\n')
      .filter(line => line.trim())
      .map(line => {
        const [hash, ...messageParts] = line.split(' ');
        return {
          hash,
          message: messageParts.join(' ')
        };
      });
  }

  isProductionReady() {
    if (!this.currentRun) return false;
    
    const { tests, build, lint } = this.currentRun.results;
    
    return tests?.success && build?.success && lint?.success;
  }

  generateReport() {
    if (!this.currentRun) return null;

    const report = {
      timestamp: new Date().toISOString(),
      summary: this.currentRun.summary,
      details: {
        tests: {
          passed: this.currentRun.results.tests?.success,
          coverage: this.currentRun.results.tests?.coverage
        },
        build: {
          passed: this.currentRun.results.build?.success
        },
        lint: {
          passed: this.currentRun.results.lint?.success,
          issueCount: this.currentRun.results.lint?.issues?.length || 0
        }
      },
      productionReady: this.isProductionReady()
    };

    return report;
  }
}

export const qualityChecker = new QualityChecker();
export default QualityChecker;
