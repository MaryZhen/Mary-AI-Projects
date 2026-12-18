"""Synthetic demo resume and target JD for zero-token guest onboarding."""

from app.schemas.structured_resume import CareerEntry, PersonalInfo, ResumeDocument
from app.services.resume_structure import document_text

SAMPLE_RESUME_TITLE = "示例简历 · 高级前端工程师"

SAMPLE_RESUME_DOCUMENT = ResumeDocument(
    personal=PersonalInfo(
        name="林知远（示例）",
        headline="高级前端开发工程师",
        email="lin.demo@example.com",
        phone="13800138000",
        location="上海",
        work_years="5年",
        highest_education="本科",
        job_status="在职-考虑机会",
        expected_city="上海 / 远程",
        expected_salary="25k-35k",
        work_type="全职",
    ),
    summary=[
        "5年Web前端研发经验，专注于React与TypeScript复杂中后台及SaaS工作台交付。",
        "熟悉前端工程化、组件库沉淀与首屏性能优化，具备Node.js接口协作与端到端测试实践。",
    ],
    skills=[
        (
            "熟练掌握 React 18/19、TypeScript、Vite，"
            "能够主导复杂状态表单与分栏工作台架构设计"
        ),
        "熟悉 Ant Design 组件体系定制、深色主题 Token 规范与响应式布局适配",
        (
            "掌握 Vitest、Testing Library 与 Playwright 自动化测试，"
            "保障核心业务链路稳定回归"
        ),
        (
            "了解 Python FastAPI / RESTful API 契约联调、"
            "SQL 基础查询与 GitHub Actions CI 流程"
        ),
    ],
    experience=[
        CareerEntry(
            organization="示例星云科技有限公司",
            title="高级前端工程师",
            period="2023.03 — 至今",
            description=(
                "担任企业SaaS核心产线前端工程师，使用React与TypeScript开发业务系统。\n"
                "负责在线文档协作工作台、多模板实时预览画布及乐观锁自动保存机制设计与落地。"
            ),
            achievements=(
                "通过路由按需加载与长表单局部渲染优化，"
                "将工作台首屏交互耗时从2.3秒降至1.0秒；\n"
                "沉淀16个高复用业务组件与统一错误反馈层，新需求平均交付周期缩短约25%。"
            ),
        ),
        CareerEntry(
            organization="示例远航软件有限公司",
            title="前端开发工程师",
            period="2021.07 — 2023.02",
            description=(
                "负责供应链运营管理后台与数据报表模块开发，"
                "配合后端完成权限隔离与导出链路。\n"
                "推动老旧JavaScript页面平滑迁移至TypeScript严格模式，建立代码检查规范。"
            ),
            achievements=(
                "完成核心订单与库存模块重构，线上前端脚本异常告警下降约40%；\n"
                "编写核心结账与导出流程自动化回归用例，减少发版前重复人工走查时间。"
            ),
        ),
    ],
    projects=[
        CareerEntry(
            organization="智能文档审阅与排版导出平台",
            role="前端负责人",
            period="2024.02 — 2024.11",
            description=(
                "面向企业法务与人事团队的结构化文档编辑平台，"
                "支持双栏原文对照、差异高亮及Word多模板导出。"
            ),
            achievements=(
                "设计结构化JSON文档模型与A4纸面亮色隔离预览方案，"
                "保障深色工作区与导出排版结构一致；\n"
                "接入Playwright端到端回归测试覆盖9条关键业务路径。"
            ),
        ),
    ],
    education=[
        CareerEntry(
            organization="示例理工大学",
            degree="本科",
            major="软件工程",
            period="2017.09 — 2021.06",
        ),
    ],
    certificates=[
        "全国计算机技术与软件专业技术资格（软件设计师）",
        "大学英语六级（CET-6）",
    ],
)

SAMPLE_RESUME_CONTENT = document_text(SAMPLE_RESUME_DOCUMENT)

SAMPLE_JOB_DESCRIPTION = "\n".join(
    [
        "【示例岗位】资深前端开发工程师（AI 应用与效率工具方向）",
        "",
        "岗位职责：",
        (
            "1. 负责 AI 生产力 Web 工作台的核心前端架构设计与高质量交付，"
            "包含复杂表单编辑、实时文档预览与异步交互体验优化；"
        ),
        "2. 持续打磨深色/亮色主题视觉细节与响应式布局，提升产品的交互流畅度与可用性；",
        (
            "3. 建设前端工程化标准、组件规范及 Vitest / Playwright 自动化回归测试体系，"
            "与 Python 后端团队紧密协作推进产品迭代；"
        ),
        "4. 关注首屏加载与长列表编辑性能，基于真实指标持续做性能调优。",
        "",
        "任职要求：",
        "1. 本科及以上学历，3 年以上现代 Web 前端开发经验，精通 React 与 TypeScript；",
        "2. 具备复杂 SaaS 工作台、富交互编辑器或文档排版预览类产品研发经验者优先；",
        (
            "3. 熟悉 Vite 构建体系、前端性能优化手段"
            "以及常见 Web 安全防护（XSS / CSRF / 会话隔离）；"
        ),
        "4. 具备微前端架构落地经验或 WebAssembly 图形渲染优化经验者加分。",
    ]
)

SAMPLE_RESUME_TITLE_EN = "Sample Resume · Senior AI Full-Stack Engineer"

SAMPLE_RESUME_DOCUMENT_EN = ResumeDocument(
    personal=PersonalInfo(
        name="Alex Lin (Sample)",
        headline="Senior AI Full-Stack Engineer",
        email="alex.lin.demo@example.com",
        phone="+1-415-555-0192",
        location="Remote (UTC+8 / Flexible)",
        work_years="5+ years",
        highest_education="B.S. Software Engineering",
        job_status="Open to Remote Opportunities",
        expected_city="Remote / Global",
        expected_salary="",
        work_type="Full-time",
    ),
    summary=[
        (
            "5+ years building production SaaS workbenches and LLM-powered web "
            "applications end-to-end with React, TypeScript, and Python FastAPI."
        ),
        (
            "Experienced in SSE streaming pipelines, structured output guardrails, "
            "performance optimization, and automated CI/E2E quality gates."
        ),
    ],
    skills=[
        "React 19, TypeScript, Vite, Ant Design, CSS Architecture & A4 Print Layout",
        "Python, FastAPI, SQLAlchemy, Alembic Migrations, PostgreSQL & SQLite",
        "LLM Structured Outputs, SSE Streaming, Prompt Evaluation & Anti-Hallucination",
        "Vitest, Testing Library, Pytest, Playwright E2E, Docker & GitHub Actions",
    ],
    experience=[
        CareerEntry(
            organization="Nebula Cloud Systems (Sample)",
            title="Senior Full-Stack Engineer",
            period="2023.03 — Present",
            description=(
                "Led end-to-end architecture for an enterprise AI document "
                "workbench using React, TypeScript, and FastAPI.\n"
                "Designed SSE streaming pipelines, optimistic-locking draft "
                "autosave, and multi-template Word/PDF export workflows."
            ),
            achievements=(
                "Reduced initial JS bundle by 97% via route-level lazy loading "
                "and vendor chunk splitting, cutting workbench TTI from 2.3s to 1.0s.\n"
                "Implemented source-block provenance and deterministic numeric "
                "guardrails with 100% adversarial hallucination catch rate in CI."
            ),
        ),
        CareerEntry(
            organization="Voyager Software Inc. (Sample)",
            title="Frontend Engineer",
            period="2021.07 — 2023.02",
            description=(
                "Built supply-chain analytics dashboards and role-isolated export "
                "pipelines in close collaboration with backend teams.\n"
                "Migrated legacy JavaScript modules to strict TypeScript and "
                "standardized automated regression testing."
            ),
            achievements=(
                "Refactored core order and inventory workflows, reducing "
                "production frontend exception alerts by 40%.\n"
                "Built automated Playwright regression suites covering 9 critical "
                "user journeys before every release."
            ),
        ),
    ],
    projects=[
        CareerEntry(
            title="AI Document Review & Export Studio",
            role="Tech Lead",
            period="2024.02 — 2024.11",
            description=(
                "Structured document review workbench featuring side-by-side "
                "word-level diffing, real-time keyword coverage scoring, and "
                "five executive DOCX/PDF templates."
            ),
            achievements=(
                "Architected an isolated light-paper A4 preview canvas inside a "
                "Linear-style dark workspace with ResizeObserver scaling.\n"
                "Delivered full bilingual (English/Chinese) localization and "
                "offline AI guardrail evaluation harness."
            ),
        ),
    ],
    education=[
        CareerEntry(
            organization="Pacific Institute of Technology (Sample)",
            degree="B.S.",
            major="Software Engineering",
            period="2017.09 — 2021.06",
        ),
    ],
    certificates=[
        "AWS Certified Solutions Architect – Associate (Sample)",
        "CET-6 English Proficiency",
    ],
)

SAMPLE_RESUME_CONTENT_EN = document_text(SAMPLE_RESUME_DOCUMENT_EN, lang="en")

SAMPLE_JOB_DESCRIPTION_EN = "\n".join(
    [
        "[Sample Role] Senior AI Full-Stack Engineer (Remote)",
        "",
        "Responsibilities:",
        (
            "1. Architect and ship LLM-powered SaaS productivity workflows "
            "end-to-end using React, TypeScript, and Python (FastAPI);"
        ),
        (
            "2. Build resilient SSE streaming pipelines, structured output "
            "verification, and offline evaluation suites to minimize hallucinations;"
        ),
        (
            "3. Optimize frontend bundle performance, rich editor UX (undo/redo, "
            "inline diffing, print/export), and automated Playwright/Pytest CI;"
        ),
        (
            "4. Collaborate asynchronously with distributed product and design "
            "teams via clear written RFCs and ADRs."
        ),
        "",
        "Requirements:",
        (
            "1. 3+ years shipping production web apps with React, TypeScript, "
            "Vite, and modern Python or Node.js APIs;"
        ),
        (
            "2. Hands-on experience with LLM APIs, streaming protocols (SSE), "
            "structured JSON validation, and API security (CSRF/XSS/rate limits);"
        ),
        "3. Experience with PostgreSQL, Docker, and GitHub Actions CI/CD;",
        "4. Bonus: Kubernetes production operations or WebAssembly experience.",
    ]
)


def get_trial_sample(lang: str = "zh") -> tuple[str, str, ResumeDocument, str]:
    if lang == "en":
        return (
            SAMPLE_RESUME_TITLE_EN,
            SAMPLE_RESUME_CONTENT_EN,
            SAMPLE_RESUME_DOCUMENT_EN,
            SAMPLE_JOB_DESCRIPTION_EN,
        )
    return (
        SAMPLE_RESUME_TITLE,
        SAMPLE_RESUME_CONTENT,
        SAMPLE_RESUME_DOCUMENT,
        SAMPLE_JOB_DESCRIPTION,
    )
