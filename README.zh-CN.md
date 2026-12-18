# Job Resume AI

[English](./README.md) | **简体中文**

根据原始简历与目标岗位描述，生成有原文依据、可编辑、可导出的中英文双语简历工作台。

> **在线演示**：http://43.153.119.205/
> - **免注册快速体验**：点击右上角 **免注册体验**（可一键切换 **EN / 中文**），自动载入预置示例简历与目标岗位 JD。
> - **公开演示说明**：体验会话含 2 次真实模型生成额度，并启用 IP 与全局日配额防刷保护；当前为 HTTP 临时预览地址（绑定自定义域名后切换 HTTPS）。

## 功能与边界

- 支持 SSE 流式生成（`POST /api/generations/stream`）：五阶段实时可视化流水线（脱敏分块 → 模型流式输出 → 引用溯源校验 → 数字一致性核验 → 结构化装配）与 `AbortController` 一键中止，并在结果页展示 `X-Request-ID`、模型/Prompt 版本、耗时、Token、引用溯源率与数字护栏报告。
- 支持 LLM 瞬时故障指数退避重试与可选备选模型自动故障转移（仅针对 429/5xx/超时，不对业务校验错误盲目重试）。
- 内置离线 AI Eval 评测套件（`backend/evals/run_eval.py`）：零费用量化 Schema 合规率、PII 脱敏率、引用溯源率、数字幻觉捕获率与对抗拦截率，已接入 GitHub Actions CI。
- 结果精修工作台内置中英混排词级 Diff 高亮与单条一键还原原文、零 Token 消耗的实时 ATS 关键词匹配评分引擎、编辑器 Undo/Redo 历史栈与快捷键（`Ctrl+Z / Ctrl+Shift+Z / Ctrl+S`）、A4 实时分页预警线与浏览器原生矢量高清 PDF 导出，以及路由级懒加载与 Vite 分包优化（入口主包由 `1,216 kB` 降至 `29.1 kB`）。
- 端到端中文 / English 双语体验：一键 `EN / 中文` 切换同步切换全站文案、Ant Design 语言包、示例简历与 JD（`/api/auth/trial?lang=en`）、模型输出语言（`output_lang`）、5 套模板预览栏目与 Word 导出标题/标签（`?lang=zh|en`）。
- 注册、登录、退出及右上角“免注册体验”（一键载入合成示例简历与岗位 JD），使用 HttpOnly Cookie 会话、三层防刷配额（单访客/IP 单向哈希/全局体验池）与用户数据隔离。
- 上传文字层 PDF 或 DOCX（5MB 以内），同意自动识别后一次完成文字提取与固定表单填写；也可手动填写表单。
- 停止编辑约 1 秒后自动保存私有草稿；点击“保存为正式版本”后原子发布并删除草稿；乐观锁防止旧页面覆盖。
- 岗位要求支持文字输入、公开链接提取（SSRF DNS 固定防护）、PNG/JPG 截图本地 OCR。
- 生产可观测与探针：`/api/health`（存活探针）与 `/api/health/ready`（数据库连通性、Alembic 迁移版本与模型配置就绪探针）。

## 本地启动（Windows）

需要 Python 3.14、Node 24。所有命令从项目根目录执行；PowerShell 使用 `npm.cmd`。

```powershell
python -m venv backend/.venv
backend/.venv/Scripts/python.exe -m pip install -r backend/requirements-dev.lock
npm.cmd ci
```

两个终端分别运行：

```powershell
npm.cmd run backend-dev
npm.cmd run dev
```

打开 http://127.0.0.1:5173 。后端默认 8000 端口，启动脚本自动执行 Alembic 迁移再启动 Uvicorn。

## 测试、评测与构建

```powershell
cd backend
.venv/Scripts/python.exe -m ruff check .
.venv/Scripts/python.exe -m ruff format --check .
.venv/Scripts/python.exe -m pytest -q
.venv/Scripts/python.exe -m evals.run_eval
```

回到项目根目录：

```powershell
npm.cmd test
npm.cmd run build
npx.cmd playwright install chromium
npm.cmd run test:e2e
```

## 架构决策记录（ADR）

- [ADR-0001: Why SSE Streaming over WebSockets](./adr/0001-sse-streaming-over-websocket.md)
- [ADR-0002: Deterministic Provenance & Numeric Guardrails](./adr/0002-deterministic-provenance-and-numeric-guardrails.md)
- [ADR-0003: Zero-Dependency Client Word Diff & Live ATS Scoring](./adr/0003-zero-dependency-client-diff-and-ats-scoring.md)

## 部署与安全说明

Docker、PostgreSQL Compose 和 GitHub Actions 配置见 [DEPLOYMENT.md](./DEPLOYMENT.md)。
项目内 `docs/` 是本地私有资料，含敏感信息，不进入 Git 或 Docker 镜像。
