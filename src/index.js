import { orchestrator } from './core/orchestrator.js';
import { monitor } from './core/monitor.js';
import { logger } from './utils/logger.js';
import config from './config/index.js';

process.on('uncaughtException', (error) => {
  logger.error(`Uncaught exception: ${error.message}`);
  logger.error(error.stack);
  process.exit(1);
});

process.on('unhandledRejection', (reason, promise) => {
  logger.error(`Unhandled rejection at: ${promise}`);
  logger.error(reason);
});

process.on('SIGINT', async () => {
  logger.info('Received SIGINT, shutting down...');
  await orchestrator.stop();
  process.exit(0);
});

process.on('SIGTERM', async () => {
  logger.info('Received SIGTERM, shutting down...');
  await orchestrator.stop();
  process.exit(0);
});

async function main() {
  const args = process.argv.slice(2);
  const command = args[0] || 'start';

  console.log(`
╔══════════════════════════════════════════════════════════════╗
║                    AI Orchestrator v${config.orchestrator.version}                    ║
║         Self-Supervised AI Coding Assistant Manager          ║
╚══════════════════════════════════════════════════════════════╝
  `);

  switch (command) {
    case 'start':
      logger.info('Starting in continuous mode...');
      await orchestrator.start();
      break;

    case 'dashboard':
      logger.info('Starting dashboard only...');
      monitor.start();
      console.log(`\nDashboard available at: http://localhost:${monitor.port}`);
      console.log('Press Ctrl+C to stop\n');
      break;

    case 'once':
      logger.info('Running single iteration...');
      const result = await orchestrator.runOnce();
      console.log('\nResult:', JSON.stringify(result, null, 2));
      process.exit(result.quality.allPassed ? 0 : 1);

    case 'status':
      await orchestrator.initialize();
      const status = orchestrator.getStatus();
      console.log('\nOrchestrator Status:');
      console.log(JSON.stringify(status, null, 2));
      process.exit(0);

    case 'health':
      await orchestrator.initialize();
      const health = await orchestrator.healthCheck();
      console.log('\nHealth Check Results:');
      console.log(JSON.stringify(health, null, 2));
      process.exit(0);

    case 'check':
      await orchestrator.initialize();
      const quality = await import('./core/quality.js');
      const qualityResult = await quality.qualityChecker.runAll();
      console.log('\nQuality Check Results:');
      console.log(JSON.stringify(qualityResult.summary, null, 2));
      process.exit(qualityResult.summary.allPassed ? 0 : 1);

    default:
      console.log(`
Usage: node src/index.js [command]

Commands:
  start     Start the continuous self-supervised loop (default)
  dashboard Start the web dashboard only
  once      Run a single quality check iteration
  status    Show current orchestrator status
  health    Run health check on all agents
  check     Run quality checks only

Environment Variables:
  ORCHESTRATOR_PROJECT_PATH    Path to the project to improve
  ORCHESTRATOR_MAX_ITERATIONS  Maximum iterations (default: 1000)
  ORCHESTRATOR_CHECK_INTERVAL  Check interval in ms (default: 60000)
  ORCHESTRATOR_PRODUCTION_BRANCH  Production branch name (default: main)
      `);
      process.exit(0);
  }
}

main().catch((error) => {
  logger.error(`Fatal error: ${error.message}`);
  logger.error(error.stack);
  process.exit(1);
});
