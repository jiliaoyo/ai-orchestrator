import BaseAgent from './base.js';

class ClaudeAgent extends BaseAgent {
  constructor(config) {
    super('claude', config);
  }

  buildArgs(task, options) {
    const args = [...this.config.args];
    
    if (options.interactive === false) {
      args.push('--print');
    }

    if (task.type === 'file') {
      args.push('--file', task.file);
    }

    if (task.prompt) {
      args.push(task.prompt);
    }

    if (task.maxTokens) {
      args.push('--max-tokens', task.maxTokens.toString());
    }

    if (task.model) {
      args.push('--model', task.model);
    }

    if (options.resume) {
      args.push('--resume');
    }

    return args;
  }

  getEnvVars() {
    const env = {};
    if (process.env.ANTHROPIC_API_KEY) {
      env.ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY;
    }
    return env;
  }

  async executeWithResume(task, options = {}) {
    let result = await this.execute(task, options);
    
    if (!result.success && result.stderr?.includes('resume')) {
      this.logger.info('Attempting to resume session...');
      result = await this.execute(task, { ...options, resume: true });
    }
    
    return result;
  }

  async analyzeCode(filePath, options = {}) {
    return this.execute({
      type: 'file',
      file: filePath,
      prompt: `Analyze this code file and provide suggestions for improvement. Focus on:
1. Code quality and best practices
2. Potential bugs or issues
3. Performance optimizations
4. Security concerns
5. Test coverage suggestions`
    }, options);
  }

  async fixIssues(issues, options = {}) {
    const prompt = `Fix the following issues in the codebase:
${issues.map((issue, i) => `${i + 1}. ${issue.description || issue}`).join('\n')}

Please make the necessary changes to resolve these issues.`;

    return this.execute({ prompt }, options);
  }

  async runTests(testCommand, options = {}) {
    return this.execute({
      prompt: `Run the test suite using: ${testCommand}. Analyze any failures and suggest fixes.`
    }, options);
  }
}

export default ClaudeAgent;
