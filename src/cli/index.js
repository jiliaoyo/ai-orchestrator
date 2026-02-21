import { Command } from 'commander';
import chalk from 'chalk';
import { orchestrator } from '../core/orchestrator.js';
import { agentManager } from '../agents/index.js';
import { qualityChecker } from '../core/quality.js';
import { selfSupervisor } from '../core/supervisor.js';
import config from '../config/index.js';

const program = new Command();

program
  .name('ai-orchestrator')
  .description('Self-supervised AI coding assistant orchestrator')
  .version(config.orchestrator.version);

program
  .command('start')
  .description('Start the continuous self-supervised improvement loop')
  .option('-p, --project <path>', 'Project path', config.orchestrator.projectPath)
  .option('-i, --iterations <number>', 'Max iterations', parseInt, config.orchestrator.maxIterations)
  .action(async (options) => {
    console.log(chalk.green('Starting AI Orchestrator...'));
    console.log(chalk.gray(`Project: ${options.project}`));
    console.log(chalk.gray(`Max iterations: ${options.iterations}`));
    
    await orchestrator.start();
  });

program
  .command('status')
  .description('Show current orchestrator status')
  .action(async () => {
    await orchestrator.initialize();
    const status = orchestrator.getStatus();
    
    console.log(chalk.bold('\n=== Orchestrator Status ===\n'));
    
    console.log(chalk.cyan('Supervisor:'));
    console.log(`  Running: ${status.supervisor.isRunning ? chalk.green('Yes') : chalk.red('No')}`);
    console.log(`  Paused: ${status.supervisor.isPaused ? chalk.yellow('Yes') : chalk.gray('No')}`);
    console.log(`  Iteration: ${status.supervisor.iteration}/${status.supervisor.maxIterations}`);
    console.log(`  Uptime: ${formatDuration(status.supervisor.uptime)}`);
    
    console.log(chalk.cyan('\nQueue:'));
    console.log(`  Pending: ${status.supervisor.queueStats.pending}`);
    console.log(`  Processing: ${status.supervisor.queueStats.processing}`);
    console.log(`  Completed: ${status.supervisor.queueStats.completed}`);
    console.log(`  Failed: ${status.supervisor.queueStats.failed}`);
    
    console.log(chalk.cyan('\nAgents:'));
    for (const [name, agent] of Object.entries(status.agents)) {
      const statusIcon = agent.enabled ? (agent.active ? chalk.green('●') : chalk.gray('○')) : chalk.red('✗');
      console.log(`  ${statusIcon} ${name}: ${agent.successRate} success rate`);
    }
  });

program
  .command('health')
  .description('Run health check on all agents')
  .action(async () => {
    console.log(chalk.bold('\n=== Health Check ===\n'));
    
    await orchestrator.initialize();
    const health = await orchestrator.healthCheck();
    
    console.log(chalk.cyan('Agents:'));
    for (const check of health.agents) {
      const icon = check.available ? chalk.green('✓') : chalk.red('✗');
      console.log(`  ${icon} ${check.name}: ${check.available ? 'Available' : 'Not available'}`);
    }
    
    console.log(chalk.cyan('\nGit:'));
    console.log(`  Status: ${health.git.clean ? chalk.green('Clean') : chalk.yellow(`${health.git.changes?.length || 0} changes`)}`);
    console.log(`  Branch: ${health.branch.branch}${health.branch.isProduction ? chalk.green(' (production)') : ''}`);
  });

program
  .command('check')
  .description('Run quality checks')
  .action(async () => {
    console.log(chalk.bold('\n=== Quality Check ===\n'));
    
    await orchestrator.initialize();
    const result = await qualityChecker.runAll();
    
    const testsIcon = result.results.tests?.success ? chalk.green('✓') : chalk.red('✗');
    const buildIcon = result.results.build?.success ? chalk.green('✓') : chalk.red('✗');
    const lintIcon = result.results.lint?.success ? chalk.green('✓') : chalk.red('✗');
    
    console.log(`${testsIcon} Tests: ${result.results.tests?.success ? 'Passed' : 'Failed'}`);
    console.log(`${buildIcon} Build: ${result.results.build?.success ? 'Passed' : 'Failed'}`);
    console.log(`${lintIcon} Lint: ${result.results.lint?.success ? 'Passed' : 'Failed'}`);
    
    console.log(chalk.bold(`\nSummary: ${result.summary.passCount}/${result.summary.totalCount} passed (${result.summary.passRate})`));
    
    if (result.summary.allPassed) {
      console.log(chalk.green('\n✓ All quality checks passed!'));
    } else {
      console.log(chalk.red('\n✗ Some quality checks failed'));
    }
  });

program
  .command('task')
  .description('Add a manual task to the queue')
  .argument('<prompt>', 'Task prompt')
  .option('-a, --agent <name>', 'Agent to use', 'claude')
  .option('-t, --type <type>', 'Task type', 'manual')
  .action(async (prompt, options) => {
    await orchestrator.initialize();
    
    const taskId = orchestrator.addTask({
      type: options.type,
      prompt,
      agent: options.agent
    });
    
    console.log(chalk.green(`Task added with ID: ${taskId}`));
  });

program
  .command('pause')
  .description('Pause the supervisor')
  .action(() => {
    selfSupervisor.pause();
    console.log(chalk.yellow('Supervisor paused'));
  });

program
  .command('resume')
  .description('Resume the supervisor')
  .action(() => {
    selfSupervisor.resume();
    console.log(chalk.green('Supervisor resumed'));
  });

program
  .command('stop')
  .description('Stop the orchestrator')
  .action(async () => {
    console.log(chalk.yellow('Stopping orchestrator...'));
    await orchestrator.stop();
    console.log(chalk.green('Orchestrator stopped'));
    process.exit(0);
  });

function formatDuration(ms) {
  const seconds = Math.floor(ms / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);

  if (days > 0) return `${days}d ${hours % 24}h`;
  if (hours > 0) return `${hours}h ${minutes % 60}m`;
  if (minutes > 0) return `${minutes}m ${seconds % 60}s`;
  return `${seconds}s`;
}

export default program;
