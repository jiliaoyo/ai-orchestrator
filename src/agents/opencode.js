import BaseAgent from './base.js';

class OpenCodeAgent extends BaseAgent {
  constructor(config) {
    super('opencode', config);
  }

  buildArgs(task, options) {
    const args = [...this.config.args];
    
    if (task.type === 'refactor') {
      args.push('refactor');
      if (task.file) {
        args.push('--file', task.file);
      }
    } else if (task.type === 'test') {
      args.push('test');
      if (task.file) {
        args.push('--file', task.file);
      }
    } else if (task.type === 'document') {
      args.push('document');
    } else if (task.type === 'review') {
      args.push('review');
    }

    if (task.prompt) {
      args.push('--prompt', task.prompt);
    }

    if (options.scope) {
      args.push('--scope', options.scope);
    }

    if (options.language) {
      args.push('--language', options.language);
    }

    if (task.model) {
      args.push('--model', task.model);
    }

    return args;
  }

  getEnvVars() {
    const env = {};
    if (process.env.OPENCODE_API_KEY) {
      env.OPENCODE_API_KEY = process.env.OPENCODE_API_KEY;
    }
    return env;
  }

  async refactorCode(filePath, options = {}) {
    return this.execute({
      type: 'refactor',
      file: filePath,
      prompt: options.instructions || 'Refactor this code to improve readability, maintainability, and performance while preserving functionality.'
    }, options);
  }

  async generateTests(filePath, options = {}) {
    return this.execute({
      type: 'test',
      file: filePath,
      prompt: 'Generate comprehensive unit tests for this file. Include edge cases and error scenarios.'
    }, options);
  }

  async generateDocumentation(options = {}) {
    return this.execute({
      type: 'document',
      prompt: 'Generate comprehensive documentation for the codebase including API documentation, usage examples, and architecture overview.'
    }, options);
  }

  async codeReview(options = {}) {
    return this.execute({
      type: 'review',
      prompt: 'Perform a thorough code review. Check for:\n1. Code quality and style consistency\n2. Potential bugs and edge cases\n3. Security vulnerabilities\n4. Performance issues\n5. Test coverage\n6. Documentation completeness'
    }, options);
  }

  async optimizePerformance(filePath, options = {}) {
    return this.execute({
      type: 'refactor',
      file: filePath,
      prompt: 'Optimize this code for better performance. Identify bottlenecks and implement improvements while maintaining functionality.'
    }, options);
  }

  async addTypeDefinitions(filePath, options = {}) {
    return this.execute({
      type: 'refactor',
      file: filePath,
      prompt: 'Add TypeScript type definitions or JSDoc annotations to improve type safety and IDE support.'
    }, options);
  }
}

export default OpenCodeAgent;
