class Dashboard {
  constructor() {
    this.ws = null;
    this.reconnectAttempts = 0;
    this.maxReconnectAttempts = 5;
    this.reconnectDelay = 3000;
    this.status = {
      supervisor: null,
      agents: null,
      quality: null
    };
    
    this.init();
  }

  init() {
    this.bindElements();
    this.bindEvents();
    this.connect();
    this.startClock();
  }

  bindElements() {
    this.elements = {
      connectionStatus: document.getElementById('connection-status'),
      currentTime: document.getElementById('current-time'),
      
      btnStart: document.getElementById('btn-start'),
      btnPause: document.getElementById('btn-pause'),
      btnResume: document.getElementById('btn-resume'),
      btnStop: document.getElementById('btn-stop'),
      
      statIteration: document.getElementById('stat-iteration'),
      progressIteration: document.getElementById('progress-iteration'),
      statStatus: document.getElementById('stat-status'),
      statUptime: document.getElementById('stat-uptime'),
      statQueue: document.getElementById('stat-queue'),
      
      qualityTests: document.getElementById('quality-tests'),
      qualityBuild: document.getElementById('quality-build'),
      qualityLint: document.getElementById('quality-lint'),
      qualitySummary: document.getElementById('quality-summary'),
      
      taskAgent: document.getElementById('task-agent'),
      taskType: document.getElementById('task-type'),
      taskPrompt: document.getElementById('task-prompt'),
      btnAddTask: document.getElementById('btn-add-task'),
      
      logsContainer: document.getElementById('logs-container')
    };
  }

  bindEvents() {
    this.elements.btnStart.addEventListener('click', () => this.start());
    this.elements.btnPause.addEventListener('click', () => this.pause());
    this.elements.btnResume.addEventListener('click', () => this.resume());
    this.elements.btnStop.addEventListener('click', () => this.stop());
    this.elements.btnAddTask.addEventListener('click', () => this.addTask());
  }

  connect() {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws`;
    
    this.ws = new WebSocket(wsUrl);
    
    this.ws.onopen = () => {
      this.log('已连接到服务器', 'success');
      this.updateConnectionStatus(true);
      this.reconnectAttempts = 0;
    };
    
    this.ws.onclose = () => {
      this.log('与服务器断开连接', 'warning');
      this.updateConnectionStatus(false);
      this.attemptReconnect();
    };
    
    this.ws.onerror = (error) => {
      this.log('WebSocket连接错误', 'error');
    };
    
    this.ws.onmessage = (event) => {
      try {
        const message = JSON.parse(event.data);
        this.handleMessage(message);
      } catch (e) {
        console.error('解析消息失败:', e);
      }
    };
  }

  attemptReconnect() {
    if (this.reconnectAttempts < this.maxReconnectAttempts) {
      this.reconnectAttempts++;
      this.log(`${this.reconnectDelay / 1000}秒后重连 (第${this.reconnectAttempts}/${this.maxReconnectAttempts}次)`, 'warning');
      setTimeout(() => this.connect(), this.reconnectDelay);
    } else {
      this.log('已达到最大重连次数，请刷新页面', 'error');
    }
  }

  handleMessage(message) {
    const { type, data } = message;
    
    switch (type) {
      case 'init':
      case 'status':
        this.updateStatus(data);
        break;
      case 'task:started':
        this.log(`任务开始: ${data.id}`, 'info');
        break;
      case 'task:success':
        this.log(`任务完成: ${data.id}`, 'success');
        break;
      case 'task:needs_followup':
        this.log(`任务需要跟进: ${data.id}`, 'warning');
        break;
      case 'supervisor:stopped':
        this.log('监督器已停止', 'warning');
        break;
      case 'loop:completed':
        this.log('循环完成', 'success');
        break;
      case 'task_added':
        this.log(`任务已添加: ${data.taskId}`, 'success');
        break;
      default:
        console.log('未知消息类型:', type);
    }
  }

  updateStatus(data) {
    this.status = data;
    
    if (data.supervisor) {
      this.updateSupervisorStatus(data.supervisor);
    }
    
    if (data.agents) {
      this.updateAgentsStatus(data.agents);
    }
    
    if (data.quality) {
      this.updateQualityStatus(data.quality);
    }
  }

  updateSupervisorStatus(supervisor) {
    const { isRunning, isPaused, iteration, maxIterations, uptime, queueStats } = supervisor;
    
    this.elements.statIteration.textContent = `${iteration} / ${maxIterations}`;
    this.elements.progressIteration.style.width = `${(iteration / maxIterations) * 100}%`;
    
    let statusText = '已停止';
    if (isRunning) {
      statusText = isPaused ? '已暂停' : '运行中';
    }
    this.elements.statStatus.textContent = statusText;
    this.elements.statStatus.className = `stat-value ${isRunning ? (isPaused ? 'warning' : 'success') : ''}`;
    
    this.elements.statUptime.textContent = this.formatDuration(uptime);
    this.elements.statQueue.textContent = `${queueStats.pending} 待处理`;
    
    this.elements.btnStart.disabled = isRunning;
    this.elements.btnPause.disabled = !isRunning || isPaused;
    this.elements.btnResume.disabled = !isPaused;
    this.elements.btnStop.disabled = !isRunning;
  }

  updateAgentsStatus(agents) {
    for (const [name, agent] of Object.entries(agents)) {
      const card = document.querySelector(`.agent-card[data-agent="${name}"]`);
      if (!card) continue;
      
      const statusEl = card.querySelector('.agent-status');
      const rateEl = card.querySelector('.agent-rate');
      const executionsEl = card.querySelector('.agent-executions');
      
      if (agent.enabled) {
        statusEl.textContent = agent.active ? '运行中' : '空闲';
        statusEl.className = `value agent-status ${agent.active ? 'active' : 'idle'}`;
      } else {
        statusEl.textContent = '已禁用';
        statusEl.className = 'value agent-status disabled';
      }
      
      rateEl.textContent = agent.successRate || 'N/A';
      executionsEl.textContent = agent.executions || 0;
    }
  }

  updateQualityStatus(quality) {
    if (!quality) {
      this.elements.qualitySummary.innerHTML = '<span class="summary-text">暂无质量检查数据</span>';
      return;
    }
    
    const { allPassed, passCount, totalCount } = quality;
    
    this.updateQualityItem(this.elements.qualityTests, quality.tests?.passed);
    this.updateQualityItem(this.elements.qualityBuild, quality.build?.passed);
    this.updateQualityItem(this.elements.qualityLint, quality.lint?.passed);
    
    const summaryClass = allPassed ? 'success' : (passCount > 0 ? 'warning' : 'error');
    this.elements.qualitySummary.innerHTML = `<span class="summary-text" style="color: var(--${summaryClass})">${passCount}/${totalCount} 项检查通过 ${allPassed ? '✓ 可发布到生产环境' : ''}</span>`;
  }

  updateQualityItem(element, passed) {
    const iconEl = element.querySelector('.quality-icon');
    const statusEl = element.querySelector('.quality-status');
    
    if (passed === true) {
      iconEl.textContent = '✓';
      statusEl.textContent = '通过';
      statusEl.className = 'quality-status passed';
    } else if (passed === false) {
      iconEl.textContent = '✗';
      statusEl.textContent = '失败';
      statusEl.className = 'quality-status failed';
    } else {
      iconEl.textContent = '⏳';
      statusEl.textContent = '等待中';
      statusEl.className = 'quality-status pending';
    }
  }

  updateConnectionStatus(connected) {
    this.elements.connectionStatus.textContent = connected ? '已连接' : '未连接';
    this.elements.connectionStatus.className = `status-badge ${connected ? 'connected' : 'disconnected'}`;
  }

  send(type, data = {}) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type, ...data }));
    }
  }

  start() {
    this.send('start');
    this.log('正在启动监督器...', 'info');
  }

  pause() {
    this.send('pause');
    this.log('正在暂停监督器...', 'warning');
  }

  resume() {
    this.send('resume');
    this.log('正在继续监督器...', 'info');
  }

  stop() {
    this.send('stop');
    this.log('正在停止监督器...', 'warning');
  }

  addTask() {
    const agent = this.elements.taskAgent.value;
    const type = this.elements.taskType.value;
    const prompt = this.elements.taskPrompt.value.trim();
    
    if (!prompt) {
      this.log('请输入任务描述', 'error');
      return;
    }
    
    this.send('add_task', { agent, type, prompt });
    this.elements.taskPrompt.value = '';
  }

  log(message, type = 'info') {
    const entry = document.createElement('div');
    entry.className = 'log-entry';
    
    const time = document.createElement('span');
    time.className = 'log-time';
    time.textContent = new Date().toLocaleTimeString();
    
    const typeEl = document.createElement('span');
    typeEl.className = `log-type ${type}`;
    const typeText = {
      'info': '信息',
      'success': '成功',
      'warning': '警告',
      'error': '错误'
    };
    typeEl.textContent = typeText[type] || type.toUpperCase();
    
    const msgEl = document.createElement('span');
    msgEl.className = 'log-message';
    msgEl.textContent = message;
    
    entry.appendChild(time);
    entry.appendChild(typeEl);
    entry.appendChild(msgEl);
    
    this.elements.logsContainer.insertBefore(entry, this.elements.logsContainer.firstChild);
    
    while (this.elements.logsContainer.children.length > 100) {
      this.elements.logsContainer.removeChild(this.elements.logsContainer.lastChild);
    }
  }

  formatDuration(ms) {
    const seconds = Math.floor(ms / 1000);
    const minutes = Math.floor(seconds / 60);
    const hours = Math.floor(minutes / 60);
    const days = Math.floor(hours / 24);
    
    if (days > 0) return `${days}天 ${hours % 24}小时`;
    if (hours > 0) return `${hours}小时 ${minutes % 60}分`;
    if (minutes > 0) return `${minutes}分 ${seconds % 60}秒`;
    return `${seconds}秒`;
  }

  startClock() {
    const updateClock = () => {
      this.elements.currentTime.textContent = new Date().toLocaleString();
    };
    updateClock();
    setInterval(updateClock, 1000);
  }
}

document.addEventListener('DOMContentLoaded', () => {
  window.dashboard = new Dashboard();
});
