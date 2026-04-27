# AI Markdown 编辑器 · 技术架构文档

> **状态**: v0.1 · MVP 立项稿
> **更新**: 2026-04
> **配套文档**: PRD.md

---

## 1. 概览

### 1.1 技术栈

| 层 | 选型 | 理由摘要 |
|---|---|---|
| 桌面外壳 | Tauri 2 | 体积小、内存低、Rust 后端 |
| 前端框架 | React 18 + TypeScript 5 | Tiptap 集成成熟、生态广 |
| 编辑器内核 | Tiptap 3 | ProseMirror 底座、扩展架构清晰 |
| 样式 | Tailwind 4 + shadcn/ui | 编译快、组件可控 |
| 状态管理 | Zustand 5 | API 极简、无 Provider |
| Monorepo | pnpm workspace + Turborepo | 增量构建、轻量配置 |
| Markdown 解析 | unified + remark | AST 操作干净、插件丰富 |
| LLM 接入 | 自写 OpenRouter HTTP 客户端 | 不引入大型 SDK，~50 行代码 |
| 测试 | Vitest + Playwright | 快、与 Vite 同源 |
| 打包发布 | tauri-action (GitHub Actions) | 三平台 matrix 自动 build |

### 1.2 架构原则

1. **三层解耦**：协议 / Agent 内核 / UI 严格分离，包间不能违规 import；其中协议层零运行时（纯 TS 类型）
2. **Agent 只产 Patch**：Agent 不直接修改文档与元信息，只产出 Patch，由 UI 层 apply；用户最终裁决
3. **本地优先**：文档与配置存本地、API Key 入系统钥匙串、AI 调度在客户端完成（不依赖后端服务）
4. **面向社区扩展**：通过 Skills + Subagent 接口让贡献者自定义场景而无需改内核

---

## 2. 三层架构

```
┌─────────────────────────────────────┐
│  editor-ui                          │
│  React + Tiptap + Zustand + Tailwind│
└──────────────┬──────────────────────┘
               │ 命令 / 事件 / 流 / 查询
┌──────────────▼──────────────────────┐
│  protocol                           │
│  Document, Command, Event, Patch    │
└──────────────┬──────────────────────┘
               │ 类型契约
┌──────────────▼──────────────────────┐
│  agent-core                         │
│  Dispatcher, Subagents,             │
│  Skills, Hooks, OpenRouter Client   │
└─────────────────────────────────────┘
```

### 2.1 包边界纪律

| 包 | 可以 import | 禁止 import |
|---|---|---|
| `protocol` | （无任何运行时依赖） | 所有 |
| `agent-core` | protocol | React, Tiptap, DOM, 任何 UI 库 |
| `editor-ui` | protocol, agent-core 的公共 API | agent-core 的内部模块 |

强制执行方式：

- **V1.0**：包物理隔离 + tsconfig project references + code review 把关；不引入额外 lint 配置
- **V1.1**：引入 ESLint `eslint-plugin-boundaries` 或 turbo boundary 检查，CI 在 PR 时自动拦截违规导入

### 2.2 通信机制

UI 与 agent-core 通过四种方式交互：

```typescript
interface Dispatcher {
  send(cmd: Command): Promise<{ commandId: string }>
  stream(cmd: Command): AsyncIterable<Event>
  on<T extends Event['type']>(
    type: T,
    handler: (e: Event & { type: T }) => void
  ): Unsubscribe
  query(key: 'implicit-preferences' | 'session-stats'): Promise<unknown>
}
```

**这是 agent-core 的唯一公共门面**。UI 层不能访问 agent-core 的任何其他 API。

---

## 3. 协议层 (protocol)

整个协议层 ~150 行 TypeScript，无运行时代码。

### 3.1 Document 模型

```typescript
interface Document {
  id: string
  meta: MetaField[]
  outline: Section[]
  blocks: Block[]
  references: Reference[]
  excludedMetaKeys: string[]
  createdAt: number
  updatedAt: number
}

interface MetaField {
  key: string             // snake_case 英文
  label: string           // 展示用，可中文
  value: string
  origin: Origin
  proposedBy?: 'onboarding' | 'behavior' | 'writing'
}

type Origin = 'user' | 'ai-pending' | 'ai-accepted'

interface Section {
  id: string
  title: string
  intent: string          // AI 续写时的判断依据
  keyPoints: string[]
  estimatedWords?: number
  blockIds: string[]
  parentId?: string       // H1 / H2 两级嵌套
}

interface Block {
  id: string
  type: BlockType
  content: string         // Markdown 源码
  origin: Origin
  sectionId: string
  aiContext?: AIContext
}

type BlockType =
  | 'paragraph'
  | 'heading'
  | 'list'
  | 'code'
  | 'quote'
  | 'mermaid'

interface AIContext {
  prompt: string          // 当时用的 prompt 摘要
  modelId: string
  generatedAt: number
}

interface Reference {
  id: string
  filename: string
  filePath: string
  content: string         // 提取后纯文本
  importedAt: number
}
```

### 3.2 设计取舍

- **`meta` 用数组而非对象**：要保留顺序、要存 origin、要支持 label
- **所有 value 都是 string**：MVP 不区分类型，避免过早抽象
- **block content 是 Markdown 字符串而不是 ProseMirror JSON**：Markdown 是事实标准，agent 不应该知道 Tiptap 的存在
- **大纲只支持两级**：H1 / H2，UI 简单，覆盖 95% 场景
- **`createdAt` / `updatedAt` 用 unix ms**：跨平台序列化无歧义
- **序列化函数放在 agent-core 而非 protocol**：`parseDocument(md): Document` 与 `serializeDocument(doc): string` 依赖 unified + remark，会破坏 protocol 的"零运行时"承诺。放在 `agent-core/src/serialization/` 既保 protocol 纯净，UI 层也无需直接调用（保存/加载由 Tauri 后端发起，前端通过 dispatcher 桥接）

### 3.3 Command 类型

```typescript
type Command =
  | { type: 'continue'; blockId: string }
  | { type: 'rewrite'; blockId: string; instruction: string }
  | { type: 'ghost'; blockId: string; cursorOffset: number }
  | { type: 'coherence-check' }
  | { type: 'propose-meta-fields' }
  | { type: 'init-outline'; topic: string; docType: string; audience: string }
  | { type: 'refine-outline'; userMessage: string }
  | { type: 'import-reference'; filePath: string }
```

不包含 undo/redo（UI 层职责）和 save/load（Tauri 宿主职责）。

### 3.4 Event 类型

```typescript
type Event =
  | { type: 'patch'; patches: Patch[] }
  | { type: 'stream-token'; commandId: string; token: string }
  | { type: 'stream-end'; commandId: string }
  | { type: 'error'; commandId: string; message: string }
  | { type: 'coherence-report'; issues: CoherenceIssue[] }
  | { type: 'meta-field-proposed'; field: MetaField; reason: string }

interface CoherenceIssue {
  type: 'tone-drift' | 'argument-conflict' | 'outline-deviation' | 'meta-mismatch'
  blockId: string
  message: string
  suggestedFix?: string
}
```

**流式生成 + Patch 协同语义**（WriterAgent 续写 / 改写时遵循）：

1. WriterAgent 收到命令后**先发** `{ type: 'patch', patches: [{ op: 'block.insert', block: { id, content: '', origin: 'ai-pending', ... }}] }`
2. 流式生成期间持续发 `{ type: 'stream-token', commandId, token }`；UI 把 token 实时追加进该 block 的 Tiptap 视图，**不发 patch、不写 Zustand**
3. 生成结束发 `{ type: 'stream-end', commandId }`；UI 此时一次性把累积文本写回 Zustand
4. 用户点 ✓ 接受 → UI 发 `{ op: 'block.replace-content', blockId, newOrigin: 'user', asPending: false }`（newContent 省略，仅落定 origin）

这样 **stream-token 不与 patch 竞争真值**：patch 决定块的存在与最终结构，token 只在 UI 视图层流动。

### 3.5 Patch 类型

```typescript
type Patch =
  | { op: 'block.insert'; afterBlockId: string; block: Block }
  | {
      op: 'block.replace-content'
      blockId: string
      newContent?: string        // 缺省 = 仅更新 origin
      newOrigin?: Origin         // 缺省 = 不动 origin
      asPending: boolean
    }
  | {
      op: 'meta.set'             // upsert：不存在则插入，存在则更新
      key: string
      value: string
      label?: string
      origin?: Origin
      proposedBy?: 'onboarding' | 'behavior' | 'writing'
    }
  | { op: 'meta.remove'; key: string }
  | { op: 'outline.replace'; sections: Section[] }
```

`asPending` 字段：决定改完后是 ai-pending 还是直接 user。Agent 输出的 patch 通常 `asPending: true`，UI 层在用户确认后发出 `asPending: false` 的 patch 落地。

**设计原则**：宁可一个 op 多几个可选字段，不要把同一概念拆成多个 op。
- `block.replace-content` 可以**只改 origin 不改内容**（`newContent` 省略），这覆盖了原 `block.set-origin` 的全部用途
- `meta.set` 是 upsert，覆盖了原 `meta.add` 与 `meta.update-value`

---

## 4. Agent 内核架构 (agent-core)

### 4.1 主控 Dispatcher

```typescript
class MainDispatcher implements Dispatcher {
  private subagents: Map<string, Subagent>
  private skills: Skill[]                    // 启动时一次性加载
  private behaviorTracker: BehaviorTracker
  private llmClient: OpenRouterClient

  async send(cmd: Command) { /* ... */ }
  stream(cmd: Command) { /* ... */ }
  on(type, handler) { /* ... */ }
  query(key) { /* ... */ }
}
```

主 Dispatcher 的职责：
- 接收 Command，决定路由到哪个 Subagent
- 注入共享上下文（meta, outline, recent signals）
- 接收 Subagent 输出，校验 patch 权限后发布事件给 UI（见 §4.5 工具权限策略）
- 维护行为感知 session

### 4.2 Subagent 清单

| Subagent | 处理的命令 | 模型 tier | 工具权限 |
|---|---|---|---|
| WriterAgent | `continue`, `rewrite`, `ghost` | medium（continue/rewrite）/ small（ghost） | 只读文档，输出 block patch |
| CoherenceAgent | `coherence-check` | large（按需） | 只读全文，输出 issues |
| MetaAgent | `propose-meta-fields` | medium | 只读文档+信号，输出 meta patch |
| OutlineAgent | `init-outline`, `refine-outline` | medium | 输出 outline patch |

**说明**：
- WriterAgent 把续写、改写、ghost 三种"写正文"任务合在一个 agent 里，仅按命令类型选择 tier 与是否输出占位文字，system prompt 共享。
- V1.0 行为感知是规则引擎（不调 LLM），见 §4.7，**不属于 subagent**。V1.1 引入 LLM 兜底时再评估是否抽出 BehaviorSubagent。

### 4.3 Subagent 接口契约

```typescript
interface Subagent {
  name: string
  systemPrompt: string
  modelTier: 'small' | 'medium' | 'large'
  toolPermissions: ToolPermission[]

  // 始终返回 Event 流；patch 通过 { type: 'patch', patches } event 携带
  handle(
    cmd: Command,
    context: SharedContext
  ): AsyncIterable<Event>
}

interface SharedContext {
  document: Document
  recentSignals: BehaviorSignal[]
  implicitPreferences: ImplicitPreference[]
  loadedSkills: Skill[]
}

type ToolPermission =
  | 'read.document'
  | 'read.signals'
  | 'write.body'
  | 'write.meta'
  | 'write.outline'
```

权限由 Hooks 引擎在 patch 发出前检查，违反权限的 patch 直接拒绝。

### 4.4 Skills 加载与注入

每个 Skill 是一个 `.skill.md` 文件：

```markdown
---
name: tech-blog
description: 技术博客文章，面向开发者读者
default_meta_fields:
  - key: audience
    label: 目标读者
    value: 开发者
  - key: tone
    label: 风格基调
    value: 务实、有代码示例
recommended_outline_template:
  - 问题
  - 方案
  - 取舍
  - 总结
---

[正文：写这类文档时 AI 应遵循的具体准则、示例、反例]
```

**V1.0 不引入 SkillsEngine 抽象**，仅两个纯函数：

```typescript
// 扫描目录、解析 frontmatter，返回索引（含正文）
function loadSkills(dirs: string[]): Skill[]

// 拼装为可注入 system prompt 的字符串
function formatSkillForPrompt(skill: Skill): string
```

加载流程：

1. 应用启动时调用 `loadSkills([builtinDir, '~/.editor/skills/'])`，结果存入 Dispatcher
2. Onboarding 选模板时按 `name` 选中对应 Skill
3. Subagent 调用 LLM 前把 `formatSkillForPrompt(skill)` 拼到 system prompt 里（见 §4.8 第 2 段）

V1.2 引入第三方 Skill marketplace 时再考虑抽出 SkillsRegistry / 校验流水线等。

### 4.5 策略与守卫 (Policies & Guards)

确定性逻辑，**不依赖 LLM**，用于强制 Patch 与行为采集的规则。

**V1.0 不引入通用 Hook 引擎**——5 条策略各归各家，作为相应组件的内联检查。等到 V1.2 公开 Subagent 插件 SDK、第三方 Subagent 数量增加时再抽统一抽象。

| 策略 | 归属 | 触发点 | 作用 |
|---|---|---|---|
| 字段上限 | MetaAgent 内联 | propose-meta-fields 生成 patch 前 | Meta 字段 ≥10 时不再提议新增 |
| 排除列表 | MetaAgent 内联 | propose-meta-fields 生成 patch 前 | `excludedMetaKeys` 命中的字段不再提议 |
| 工具权限 | Dispatcher 内联 | apply patch 前 | 校验 patch op 是否在 Subagent 的 toolPermissions 之内，违者拒绝 |
| 防抖触发 | BehaviorTracker 内部 | after.user.edit | 累积 30 编辑或 3 秒空闲触发 inferPreferences |
| Token 预算 | — | — | 推迟到 V1.1（见 §10.1） |

**实现要求**：每条策略都要可单独单元测试（输入 → 决策），不依赖事件总线。Dispatcher 与 Agent 之间的 patch 流通过纯函数 `validatePatch(agent, patch) → ok | reject(reason)` 串起即可。

### 4.6 模型路由

```typescript
function routeModel(
  tier: 'small' | 'medium' | 'large',
  settings: Settings
): { modelId: string; provider: 'openrouter' }
```

纯函数，不维护实例状态；配置从 settings store 读取，用户可在设置里为每档选具体模型 ID。

默认配置（用户可改）：

| Tier | 推荐模型示例 |
|---|---|
| small | `anthropic/claude-haiku-4.5` 或 `meta-llama/llama-3.1-8b-instruct` |
| medium | `anthropic/claude-sonnet-4.6` |
| large | `anthropic/claude-opus-4.7` |

### 4.7 行为感知循环

```typescript
class BehaviorTracker {
  private signals: BehaviorSignal[] = []
  private preferences: ImplicitPreference[] = []

  addSignal(signal: BehaviorSignal): void
  inferPreferences(): ImplicitPreference[]
  decay(): void
  reset(): void
}

interface BehaviorSignal {
  // 7 个原子事件对应 PRD §4.8 的 5 类信号：
  //   删改 = edit-delta；接受率 = accept + reject；
  //   节奏 = idle + jump；风格 = style-shift；结构 = structure-change
  type: 'edit-delta' | 'accept' | 'reject' | 'idle'
      | 'jump' | 'style-shift' | 'structure-change'
  timestamp: number
  metadata: Record<string, unknown>
}

interface ImplicitPreference {
  description: string       // 给用户看的描述
  confidence: number        // 0-1
  detectedAt: number
  decayAt: number           // 失效时间
  proposedAction?: Patch    // 建议的 Meta 更新
}
```

推断时机（由 DebounceHook 触发）：
- 累积 30 编辑事件
- 用户停顿 ≥3 秒
- 连续 ≥2 次拒绝 AI 输出（强信号）

### 4.8 Prompt 拼装管道

每次 Subagent 调用 LLM 时，拼装顺序为：

```
1. [System]      Subagent 自身的 system prompt
2. [System]      加载的 Skill 正文
3. [User Block]  meta（YAML 序列化）
4. [User Block]  当前 section 的 intent
5. [User Block]  上下文（前后 N 块 / 全文摘要）
6. [User Block]  RAG 命中的 references 片段（V1.1）
7. [User Block]  近期隐式偏好（自然语言序列化）
8. [User Block]  本次显式指令（如"更简洁"）
```

权重原则（在 prompt 模板里通过措辞强调）：

> **显式 Meta 契约 > 显式指令 > 隐式偏好**

Token 预算（默认）：

| 部分 | 预算 |
|---|---|
| meta + outline intent | ≤ 500 tokens |
| 上下文 | ≤ 4000 tokens（超出走层级摘要） |
| references | ≤ 2000 tokens |
| 隐式偏好 | ≤ 200 tokens |
| 显式指令 | ≤ 300 tokens |

---

## 5. UI 层架构 (editor-ui)

### 5.1 模块划分

```
editor-ui/
├── components/         # React 组件
│   ├── Editor.tsx      # 主编辑器
│   ├── MetaPanel.tsx
│   ├── OutlinePanel.tsx
│   ├── ReferencesPanel.tsx
│   ├── OnboardingFlow.tsx
│   ├── DiffView.tsx
│   └── Settings.tsx
├── tiptap-bridge/      # Tiptap ↔ Document 转换
│   ├── extensions/
│   │   ├── ThreeStateMark.ts
│   │   └── MermaidNode.ts
│   ├── toMarkdown.ts
│   └── fromMarkdown.ts
├── dispatcher-bridge/  # Dispatcher 订阅与 patch 应用
│   ├── applyPatch.ts
│   ├── eventHandlers.ts
│   └── ghostText.ts
└── stores/             # Zustand stores
    ├── document.ts
    ├── ui.ts
    └── settings.ts
```

### 5.2 Tiptap 自定义扩展

**ThreeStateMark**：用 ProseMirror Mark 实现三态视觉

```typescript
const ThreeStateMark = Mark.create({
  name: 'origin',

  addAttributes() {
    return {
      state: {
        default: 'user',
        renderHTML: (attrs) => ({ 'data-origin': attrs.state }),
        parseHTML: (el) => el.getAttribute('data-origin'),
      },
    }
  },
  // CSS 通过 [data-origin="ai-pending"] 选择器渲染样式
})
```

### 5.3 状态管理职责划分

| 状态类型 | 由谁管理 |
|---|---|
| 文档树 / 光标 / 选区 | Tiptap 内部 |
| 文档镜像（Document 对象） | Zustand `useDocumentStore` |
| Meta Panel 折叠、当前选中节、Modal 显示 | Zustand `useUIStore` |
| 用户设置 | Zustand `useSettingsStore`（持久化到 Tauri 文件） |

**关键约束**：不要把 Tiptap 状态同步进 Zustand，否则陷入双向绑定地狱。

### 5.4 Patch 应用流程

```
1. agent-core dispatcher 发出 patch event
2. UI 层 dispatcher-bridge/eventHandlers.ts 接收
3. 对每个 patch 调用 applyPatch:
   - 修改 Zustand 中的 Document
   - 计算 Tiptap 需要的变更（如插入新块）
   - 通过 Tiptap commands 同步到编辑器
4. 用户点 ✓ 接受时:
   - 发出 origin: 'user' 的 patch（asPending: false）
   - 同样流程更新
```

### 5.5 数据真值与同步流

| 层 | 角色 | 写入路径 |
|---|---|---|
| 磁盘 `.md` 文件 | **持久化真值** | 仅 Tauri 后端 commands 写入 |
| Zustand `useDocumentStore.document` | 内存镜像 + 未保存编辑 | 所有 patch、所有用户键盘修改最终汇集到此 |
| Tiptap 内部文档 | 渲染态 | 应用启动 / patch apply 时从 Zustand 派生；用户键盘事件直接更新此态 |

**同步规则**：

- **加载**：Tauri `read_document(path)` → Markdown 字符串 → `parseDocument()` → 写入 Zustand → Tiptap 从 Zustand 初始化
- **用户键盘输入**：Tiptap 直接更新 → `200ms` 防抖 → 反写 Zustand（仅 body / 三态 mark；不直接同步 Tiptap 内部状态）
- **Agent patch**：Dispatcher 发 patch event → `applyPatch` 同步更新 Zustand 与 Tiptap（Tiptap 通过 commands API 改）
- **流式 token**：仅追加进当前 ai-pending 块的 Tiptap 视图，**不发 patch、不写 Zustand**；`stream-end` 后由 UI 一次性把累积文本写回 Zustand（见 §3.4 末尾）
- **保存**：Cmd+S → 读 Zustand → `serializeDocument()` → Tauri `write_document(path, md)`

**关键约束**（重述 §5.3）：不要把 Tiptap 内部状态双向绑定进 Zustand。Tiptap 是 body 层面的"事实标准"，Zustand 只在防抖事件触发时读快照。

---

## 6. 项目结构

```
ai-md-editor/
├── apps/
│   └── desktop/                # Tauri 应用入口
│       ├── src-tauri/          # Rust 后端
│       │   ├── src/
│       │   │   ├── main.rs
│       │   │   ├── commands.rs # Tauri Commands (FS, keyring 等)
│       │   │   └── keyring.rs
│       │   └── Cargo.toml
│       ├── src/                # 前端入口
│       │   ├── App.tsx
│       │   └── main.tsx
│       └── package.json
├── packages/
│   ├── protocol/               # 协议层
│   │   ├── src/
│   │   │   ├── document.ts
│   │   │   ├── commands.ts
│   │   │   ├── events.ts
│   │   │   ├── patches.ts
│   │   │   ├── dispatcher.ts
│   │   │   └── index.ts
│   │   └── __fixtures__/       # 示例文档 JSON
│   ├── agent-core/             # AI 内核
│   │   ├── src/
│   │   │   ├── dispatcher.ts
│   │   │   ├── subagents/      # WriterAgent / OutlineAgent / MetaAgent / CoherenceAgent
│   │   │   ├── skills/         # loadSkills / formatSkillForPrompt 两个纯函数
│   │   │   ├── llm/            # OpenRouter 客户端 (~50 行)
│   │   │   ├── behavior/       # BehaviorTracker（含防抖触发逻辑）
│   │   │   ├── serialization/  # parseDocument / serializeDocument（YAML+Markdown 互转）
│   │   │   └── index.ts
│   │   └── __tests__/
│   └── editor-ui/              # UI 层
│       ├── src/
│       │   └── (见 5.1)
│       └── package.json
├── skills/                     # 内置 Skills
│   ├── blog.skill.md
│   ├── prd.skill.md
│   ├── note.skill.md
│   ├── wechat-article.skill.md
│   └── blank.skill.md
├── pnpm-workspace.yaml
├── turbo.json
├── package.json
├── README.md
├── PRD.md
└── ARCHITECTURE.md
```

---

## 7. 数据持久化

### 7.1 文档存储

每篇文档 = 一个 `.md` 文件，YAML frontmatter + Markdown body：

```markdown
---
id: abc-123
purpose: 介绍 AI 协作最佳实践
audience: 5-10 年经验的技术管理者
tone: 专业、克制
length: 约 3000 字
data_sourcing: 需附引用链接
ai_proposed_fields:
  - data_sourcing
ai_excluded_fields:
  - emotional_tone
ai_accepted_block_ids:
  - blk-7
  - blk-12
created_at: 1714032000000
updated_at: 1714115400000
outline:
  - title: 引言
    intent: 建立问题情境
    key_points:
      - 当前 AI 协作的常见误区
---

<!-- block-id: blk-1 -->
# AI 协作的最佳实践

<!-- block-id: blk-7 -->
因为 AI 的能力与人的判断之间...
```

**三态持久化规则**：

| 状态 | 持久化方式 |
|---|---|
| `user` | 默认。body 段落前一行写 `<!-- block-id: xxx -->` 单行注释 |
| `ai-accepted` | 同上写 block-id 注释；同时 frontmatter `ai_accepted_block_ids` 数组列出该 id |
| `ai-pending` | **永不持久化**。仅活在内存 + Tiptap mark；用户离开应用 = 丢弃，符合"AI 提议、用户确认"语义 |

**优势**：
- body 不再嵌套范围注释（嵌套 + Markdown 段落分割易出 bug）
- 关闭 / 崩溃不会留下"半接受"状态
- Git diff 友好：纯文本变化 + frontmatter 列表变化清晰可读

**导出**：去掉 `<!-- block-id: ... -->` 单行注释 + 删 frontmatter 即可，不需要扫描嵌套范围标记。

### 7.2 应用配置

`~/.editor/`（跨平台路径由 Tauri `app_config_dir()` 提供）：

```
~/.editor/
├── settings.json         # 主题、快捷键等
├── skills/               # 用户自定义 Skills
│   └── *.skill.md
└── recent.json           # 最近打开文件
```

### 7.3 API Key 存储

**绝不**存进 settings.json。用 Rust keyring crate 接系统钥匙串：

```rust
#[tauri::command]
async fn save_api_key(provider: String, key: String) -> Result<(), String> {
    let entry = keyring::Entry::new("ai-md-editor", &provider)
        .map_err(|e| e.to_string())?;
    entry.set_password(&key).map_err(|e| e.to_string())
}
```

---

## 8. 安全与隐私

### 8.1 数据边界

| 数据 | 边界 | 备注 |
|---|---|---|
| 文档正文 | 本地文件 | 用户写作内容，不离机 |
| Meta + Outline | 本地文件（YAML） | 同上 |
| API Key | 系统钥匙串 | 加密 |
| 行为信号 | 内存（session 级） | 不持久化，关闭即清除 |
| 隐式偏好 | 内存（session 级） | 同上 |
| LLM 调用 prompt | 发送到 OpenRouter | 用户必须知情 |

### 8.2 LLM 调用透明性

设置里显示："以下数据会随 LLM 调用发送：当前文档正文摘要、Meta、上下文 N 段、参考文件片段。" 用户可关闭"参考文件片段"等选项。

### 8.3 包边界（再次强调）

任何包的 `package.json` 都不得违反第 2.1 节的边界规则。V1.0 通过 code review 把关，V1.1 起由 CI 自动拦截违规导入（见 §2.1）。

---

## 9. 构建与发布

### 9.1 开发命令

```bash
pnpm install              # 安装所有依赖
pnpm dev                  # 启动 Tauri 开发模式
pnpm test                 # 跑所有包的测试
pnpm build                # 构建三个包
pnpm tauri build          # 出当前平台二进制
```

### 9.2 CI 流水线

GitHub Actions，三个 workflow：

1. **PR check**：lint + test + build（三平台 matrix）
2. **Release**：推 tag 时触发 tauri-action，三平台 build + 发 Release
3. **Skills validation**：检查 PR 中的 .skill.md 文件格式合法

### 9.3 版本号

Semantic Versioning：

- v0.1.x：MVP 期
- v0.2.x：功能完善
- v1.0.0：正式发布

### 9.4 签名策略

- macOS：开源项目走"未签名 + 用户右键打开"路线，省每年 $99
- Windows：不签名也能跑，首次启动有 SmartScreen 警告
- Linux：AppImage 无签名需求

---

## 10. 演进路径

### V1.0 MVP（当前）

- 单 Dispatcher 调度 4 个 Subagent（WriterAgent / CoherenceAgent / MetaAgent / OutlineAgent）
- 模型路由仅 small/medium 两档实际使用
- 内置 5 个 Skills
- 行为感知规则引擎，无 LLM 兜底

### V1.1（发布后 1-2 月）

- Coherence Agent 改异步后台运行
- 行为感知加入 LLM 兜底（模糊模式时调用 small tier，届时评估是否抽出 BehaviorSubagent）
- 改写支持分句采纳
- Markdown 导出选项细化
- RAG 支持大文件参考
- Token 预算守卫（月度告警，对应原 TokenBudgetHook）
- 引入 ESLint boundaries / turbo boundary 检查，强制三层包边界

### V1.2

- 公开 Subagent 插件 SDK，社区可写自定义 Subagent
- 支持本地模型（Ollama 桥接）
- Skills 仓库（社区贡献）

### V2.0+（探索中）

- Web 版（共享 protocol + agent-core）
- VS Code 插件（同上）
- 多人协作（Yjs）

---

## 11. 附录

### A. 术语表

| 术语 | 含义 |
|---|---|
| Block | 文档中的一个内容块（段落、标题、列表等） |
| Section | 大纲的一节 |
| MetaField | 元信息字段 |
| Origin | 内容来源（user / ai-pending / ai-accepted） |
| Patch | Agent 提议的文档修改 |
| Skill | 一个 .skill.md 文件，包含某类文档的写作准则 |
| Subagent | 处理特定类型任务的 AI 代理 |
| Hook | 事件驱动的确定性脚本 |
| Tier | 模型分级（small / medium / large） |

### B. 关键决策记录

| 决策 | 时间 | 理由 |
|---|---|---|
| 选 Tauri 不选 Electron | 立项 | 体积、内存、安全性 |
| 仅接 OpenRouter | 立项 | 简化 LLM 集成，一个接口打天下 |
| 三层包结构 | 立项 | 解耦，未来 Web/CLI 复用 |
| Meta Panel 动态 schema | 立项 | 通用写作工具不能锁死字段 |
| Tiptap 不选 Lexical | 立项 | 生态成熟度、文档质量 |
| Skills 复用 Anthropic 格式 | 立项 | 跨工具兼容、社区生态 |
| 不引入 LangChain | 立项 | Agent 调度逻辑 ~200 行 TS 写完，避免锁定 |
| Block content 用 Markdown 而不是 PM JSON | 立项 | Agent 不应知道 Tiptap 存在 |
| 不做时间线快照系统 | 立项 | undo/redo + Git 已足够 |

### C. 参考项目

| 项目 | 借鉴点 |
|---|---|
| Novel.sh | Tiptap + AI 自动补全的交互模式 |
| Marktion | Tiptap + Vercel AI SDK 集成模式 |
| vmark | Tauri + Tiptap 桌面端架构 |
| Cursor | Tab 续写 / Ghost text 交互 |
| Claude Code | Skills + Subagents + Hooks 三件套架构 |

---

## 12. 文档版本

| 版本 | 日期 | 变更 |
|---|---|---|
| v0.1 | 2026-04 | 立项稿 |
