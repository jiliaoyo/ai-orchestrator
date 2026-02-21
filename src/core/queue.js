import { EventEmitter } from 'events';
import { createNamedLogger } from '../utils/logger.js';

class TaskQueue extends EventEmitter {
  constructor(options = {}) {
    super();
    this.queue = [];
    this.processing = new Map();
    this.completed = [];
    this.failed = [];
    this.maxConcurrent = options.maxConcurrent || 3;
    this.logger = createNamedLogger('queue');
    this.isProcessing = false;
    this.taskIdCounter = 0;
  }

  add(task) {
    const taskWithId = {
      ...task,
      id: task.id || `task-${++this.taskIdCounter}`,
      createdAt: Date.now(),
      status: 'pending',
      retries: 0,
      maxRetries: task.maxRetries || 3
    };

    this.queue.push(taskWithId);
    this.logger.info(`Task ${taskWithId.id} added to queue`);
    this.emit('task:added', taskWithId);
    
    this.process();
    
    return taskWithId.id;
  }

  addBatch(tasks) {
    return tasks.map(task => this.add(task));
  }

  async process() {
    if (this.isProcessing) return;
    
    this.isProcessing = true;

    while (this.queue.length > 0 && this.processing.size < this.maxConcurrent) {
      const task = this.queue.shift();
      this.processing.set(task.id, task);
      task.status = 'processing';
      task.startedAt = Date.now();
      
      this.emit('task:started', task);
      this.logger.info(`Processing task ${task.id}`);
    }

    this.isProcessing = false;
  }

  complete(taskId, result) {
    const task = this.processing.get(taskId);
    if (!task) return;

    task.status = 'completed';
    task.completedAt = Date.now();
    task.duration = task.completedAt - task.startedAt;
    task.result = result;

    this.processing.delete(taskId);
    this.completed.push(task);
    
    this.logger.info(`Task ${taskId} completed in ${task.duration}ms`);
    this.emit('task:completed', task);
    
    this.process();
  }

  fail(taskId, error) {
    const task = this.processing.get(taskId);
    if (!task) return;

    task.retries++;
    
    if (task.retries < task.maxRetries) {
      task.status = 'retrying';
      task.lastError = error;
      this.processing.delete(taskId);
      this.queue.unshift(task);
      
      this.logger.warn(`Task ${taskId} failed, retrying (${task.retries}/${task.maxRetries})`);
      this.emit('task:retry', task);
    } else {
      task.status = 'failed';
      task.failedAt = Date.now();
      task.error = error;
      
      this.processing.delete(taskId);
      this.failed.push(task);
      
      this.logger.error(`Task ${taskId} failed permanently: ${error}`);
      this.emit('task:failed', task);
    }
    
    this.process();
  }

  getTask(taskId) {
    return this.processing.get(taskId) ||
           this.completed.find(t => t.id === taskId) ||
           this.failed.find(t => t.id === taskId) ||
           this.queue.find(t => t.id === taskId);
  }

  getStats() {
    return {
      pending: this.queue.length,
      processing: this.processing.size,
      completed: this.completed.length,
      failed: this.failed.length,
      total: this.queue.length + this.processing.size + this.completed.length + this.failed.length
    };
  }

  getPending() {
    return [...this.queue];
  }

  getProcessing() {
    return Array.from(this.processing.values());
  }

  getCompleted() {
    return [...this.completed];
  }

  getFailed() {
    return [...this.failed];
  }

  clear() {
    this.queue = [];
    this.completed = [];
    this.failed = [];
    this.processing.clear();
    this.logger.info('Queue cleared');
    this.emit('queue:cleared');
  }

  pause() {
    this.isProcessing = false;
    this.logger.info('Queue paused');
    this.emit('queue:paused');
  }

  resume() {
    this.logger.info('Queue resumed');
    this.emit('queue:resumed');
    this.process();
  }

  prioritize(taskId) {
    const index = this.queue.findIndex(t => t.id === taskId);
    if (index > 0) {
      const task = this.queue.splice(index, 1)[0];
      task.priority = 'high';
      this.queue.unshift(task);
      this.logger.info(`Task ${taskId} prioritized`);
      this.emit('task:prioritized', task);
    }
  }

  remove(taskId) {
    const index = this.queue.findIndex(t => t.id === taskId);
    if (index !== -1) {
      const task = this.queue.splice(index, 1)[0];
      this.logger.info(`Task ${taskId} removed from queue`);
      this.emit('task:removed', task);
      return true;
    }
    return false;
  }
}

export default TaskQueue;
