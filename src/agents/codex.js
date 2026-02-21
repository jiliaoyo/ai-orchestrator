import BaseAgent from './base.js';

class CodexAgent extends BaseAgent {
  constructor(config) {
    super('codex', config);
  }

  buildArgs(task, options) {
    const args = [...this.config.args];
    
    if (task.type === 'edit') {
      args.push('edit');
      if (task.file) {
        args.push('--file', task.file);
      }
    } else if (task.type === 'generate') {
      args.push('generate');
    } else if (task.type === 'explain') {
      args.push('explain');
      if (task.file) {
        args.push('--file', task.file);
      }
    }

    if (task.prompt) {
      args.push('--prompt', task.prompt);
    }

    if (options.dryRun) {
      args.push('--dry-run');
    }

    if (options.diff) {
      args.push('--diff');
    }

    if (task.model) {
      args.push('--model', task.model);
    }

    if (options.autoApprove) {
      args.push('--approve-all');
    }

    return args;
  }

  getEnvVars() {
    const env = {};
    if (process.env.OPENAI_API_KEY) {
      env.OPENAI_API_KEY = process.env.OPENAI_API_KEY;
    }
    return env;
  }

  async generateCode(prompt, options = {}) {
    return this.execute({
      type: 'generate',
      prompt
    }, options);
  }

  async editFile(filePath, instructions, options = {}) {
    return this.execute({
      type: 'edit',
      file: filePath,
      prompt: instructions
    }, options);
  }

  async explainCode(filePath, options = {}) {
    return this.execute({
      type: 'explain',
      file: filePath
    }, options);
  }

  async reviewChanges(options = {}) {
    return this.execute({
      prompt: 'Review all uncommitted changes and provide a summary of modifications. Suggest any improvements or potential issues.'
    }, options);
  }

  async implementFeature(featureDescription, options = {}) {
    return this.execute({
      type: 'generate',
      prompt: `Implement the following feature:
${featureDescription}

Please:
1. Write clean, well-documented code
2. Include error handling
3. Add appropriate tests
4. Update any relevant documentation`
    }, options);
  }

  async fixBug(bugDescription, options = {}) {
    return this.execute({
      prompt: `Fix the following bug:
${bugDescription}

Please:
1. Identify the root cause
2. Implement a fix
3. Add tests to prevent regression
4. Document the fix`
    }, options);
  }
}

export default CodexAgent;
