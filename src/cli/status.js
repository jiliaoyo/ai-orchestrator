import chalk from 'chalk';
import { orchestrator } from '../core/orchestrator.js';
import { selfSupervisor } from '../core/supervisor.js';
import config from '../config/index.js';

async function showStatus() {
  try {
    await orchestrator.initialize();
    const status = orchestrator.getStatus();
    
    console.log(chalk.bold.blue('\n╔══════════════════════════════════════════╗'));
    console.log(chalk.bold.blue('║       AI Orchestrator Status             ║'));
    console.log(chalk.bold.blue('╚══════════════════════════════════════════╝\n'));
    
    console.log(chalk.cyan('Configuration:'));
    console.log(`  Project: ${status.config.projectPath}`);
    console.log(`  Max Iterations: ${status.config.maxIterations}`);
    console.log(`  Production Branch: ${status.config.productionBranch}`);
    
    console.log(chalk.cyan('\nSupervisor:'));
    console.log(`  Status: ${status.supervisor.isRunning ? chalk.green('Running') : chalk.gray('Stopped')}`);
    console.log(`  Iteration: ${status.supervisor.iteration}/${status.supervisor.maxIterations}`);
    console.log(`  Current Task: ${status.supervisor.currentTask || 'None'}`);
    
    console.log(chalk.cyan('\nQueue:'));
    console.log(`  Pending: ${status.supervisor.queueStats.pending}`);
    console.log(`  Processing: ${status.supervisor.queueStats.processing}`);
    console.log(`  Completed: ${status.supervisor.queueStats.completed}`);
    console.log(`  Failed: ${status.supervisor.queueStats.failed}`);
    
    console.log(chalk.cyan('\nAgents:'));
    for (const [name, agent] of Object.entries(status.agents)) {
      const icon = agent.enabled ? (agent.active ? chalk.green('●') : chalk.gray('○')) : chalk.red('✗');
      console.log(`  ${icon} ${name}: ${agent.successRate} (${agent.executions} executions)`);
    }
    
    console.log(chalk.cyan('\nQuality:'));
    if (status.quality) {
      console.log(`  Last Check: ${status.quality.passCount}/${status.quality.totalCount} passed`);
      console.log(`  Production Ready: ${status.quality.allPassed ? chalk.green('Yes') : chalk.red('No')}`);
    } else {
      console.log('  No quality check data');
    }
    
    console.log('');
  } catch (error) {
    console.error(chalk.red(`Error: ${error.message}`));
    process.exit(1);
  }
}

showStatus();
