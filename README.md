# AI 编排器

自监督全自动AI编程助手管理系统，支持 Claude Code、Codex、OpenCode 三大AI助手协作。

## 功能特性

- **自监督循环系统** - 24/7持续运行，直到达到生产环境标准
- **多代理协作** - Claude Code、Codex、OpenCode三个AI助手自动协作
- **质量检查** - 自动运行测试、构建、lint检查
- **任务队列** - 支持优先级、重试、并发控制
- **Web监控界面** - 实时查看运行状态

## 安装

```bash
npm install
```

## 配置

1. 复制环境变量示例文件：
```bash
cp .env.example .env
```

2. 编辑 `.env` 文件，设置项目路径和API密钥：
```
ANTHROPIC_API_KEY=your_anthropic_key_here
OPENAI_API_KEY=your_openai_key_here
ORCHESTRATOR_PROJECT_PATH=/path/to/your/project
```

## 使用

```bash
# 启动完整系统
npm start

# 启动Web控制面板
npm run dashboard

# 查看状态
npm run status
```

## Web界面

启动后访问 http://localhost:9876 查看控制面板。

## 配置说明

编辑 `config.yaml` 文件进行详细配置：

- `maxIterations`: 最大迭代次数 (默认1000)
- `checkInterval`: 检查间隔 (默认60秒)
- `productionBranch`: 生产分支名 (默认main)

## 项目结构

```
├── src/
│   ├── agents/          # AI代理适配器
│   ├── core/            # 核心组件
│   ├── config/          # 配置管理
│   └── utils/           # 工具函数
├── public/              # Web界面
├── config.yaml          # 配置文件
└── package.json
```

## 许可证

MIT
