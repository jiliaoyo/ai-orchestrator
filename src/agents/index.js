import ClaudeAgent from './claude.js';
import CodexAgent from './codex.js';
import OpenCodeAgent from './opencode.js';
import config from '../config/index.js';

class AgentManager {
  constructor() {
    this.agents = new Map();
    this.initializeAgents();
  }

  initializeAgents() {
    if (config.agents.claude.enabled) {
      this.agents.set('claude', new ClaudeAgent(config.agents.claude));
    }
    
    if (config.agents.codex.enabled) {
      this.agents.set('codex', new CodexAgent(config.agents.codex));
    }
    
    if (config.agents.opencode.enabled) {
      this.agents.set('opencode', new OpenCodeAgent(config.agents.opencode));
    }
  }

  getAgent(name) {
    return this.agents.get(name);
  }

  getEnabledAgents() {
    return Array.from(this.agents.entries())
      .filter(([_, agent]) => agent.config.enabled)
      .sort((a, b) => a[1].config.priority - b[1].config.priority);
  }

  async executeWithAgent(agentName, task, options = {}) {
    const agent = this.getAgent(agentName);
    if (!agent) {
      throw new Error(`Agent '${agentName}' not found or disabled`);
    }
    return agent.execute(task, options);
  }

  async executeWithFallback(task, options = {}) {
    const agents = this.getEnabledAgents();
    const errors = [];

    for (const [name, agent] of agents) {
      try {
        const result = await agent.execute(task, options);
        if (result.success) {
          return { agent: name, ...result };
        }
        errors.push({ agent: name, error: result.stderr || result.error });
      } catch (error) {
        errors.push({ agent: name, error: error.message });
      }
    }

    return {
      success: false,
      errors,
      message: 'All agents failed to execute the task'
    };
  }

  async executeParallel(task, options = {}) {
    const agents = this.getEnabledAgents();
    const promises = agents.map(async ([name, agent]) => {
      try {
        const result = await agent.execute(task, options);
        return { agent: name, ...result };
      } catch (error) {
        return { agent: name, success: false, error: error.message };
      }
    });

    const results = await Promise.all(promises);
    const successful = results.filter(r => r.success);
    
    return {
      results,
      successful: successful.length,
      total: results.length,
      bestResult: successful[0] || results[0]
    };
  }

  async healthCheckAll() {
    const checks = await Promise.all(
      Array.from(this.agents.entries()).map(async ([name, agent]) => {
        const health = await agent.healthCheck();
        return { name, ...health };
      })
    );

    return checks;
  }

  getStatus() {
    const status = {};
    for (const [name, agent] of this.agents) {
      status[name] = agent.getStatus();
    }
    return status;
  }

  stopAll() {
    for (const agent of this.agents.values()) {
      agent.stop();
    }
  }
}

export const agentManager = new AgentManager();
export { ClaudeAgent, CodexAgent, OpenCodeAgent };
export default AgentManager;
