---
id: 90fa06c7-147f-45c8-ab08-0452e6f6b5a9
ai_accepted_meta_keys: []
ai_accepted_block_ids: []
ai_excluded_fields: []
created_at: 1777285741205
updated_at: 1777285798954
---

<!-- block-id: 164a5c1c-7ff2-47f5-a095-44477f870ecd -->
# AI Markdown 编辑器 · 技术架构文档

<!-- block-id: 42a07373-b4c7-4e41-856c-a77601c89fe9 -->
> **状态**: v0.2 · 精简审查版 **更新**: 2026-04-26 **配套文档**: PRD.md

<!-- block-id: 23700a4f-b715-493b-882a-42d57494422e -->
---

<!-- block-id: c62e3ccc-3834-4a17-bbdc-cfd0274f316d -->
## 1. 概览

<!-- block-id: 659c8b5c-8453-4aae-b004-b98d94df68ae -->
### 1.1 技术栈

<!-- block-id: 433c6cad-3c14-42ca-b3d4-9450ce79d14f -->
层选型理由摘要桌面外壳Tauri 2体积小、内存低、Rust 后端前端框架React 18 + TypeScript 5Tiptap 集成成熟、生态广编辑器内核Tiptap 3ProseMirror 底座、扩展架构清晰样式Tailwind 4 + shadcn/ui编译快、组件可控状态管理Zustand 5API 极简、无 ProviderMonorepopnpm workspace + Turborepo增量构建、轻量配置Markdown 解析unified + remarkAST 操作干净、插件丰富LLM 接入自写 OpenRouter HTTP 客户端不引入大型 SDK，~50 行代码测试Vitest + Playwright快、与 Vite 同源打包发布tauri-action (GitHub Actions)三平台 matrix 自动 build

<!-- block-id: 739fa721-7e55-40fb-8ba6-9b6b4447f48f -->
### 1.2 架构原则

<!-- block-id: b61a9076-02a3-43ac-b3a8-dfbdaaa4d83c -->
1. **三层解耦**：协议 / Agent 内核 / UI 严格分离，包间不能违规 import；其中协议层零运行时（纯 TS 类型）

2. **Agent 只产 Patch**：Agent 不直接修改文档与元信息，只产出 Patch，由 UI 层 apply；用户最终裁决

3. **本地优先**：文档与配置存本地、API Key 入系统钥匙串、AI 调度在客户端完成（不依赖后端服务）

4. **面向社区扩展**：通过 Skills + Subagent 接口让贡献者自定义场景而无需改内核

<!-- block-id: a607d7f2-8ae5-43ae-9972-81bb830fb6d6 -->
---

<!-- block-id: 612946ba-ad0d-4ea9-a96e-3ff08da1433e -->
## 2. 三层架构

<!-- block-id: e770fcdc-bff6-4d07-b050-3bd3e77b4aac -->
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

<!-- block-id: 5c13d4e3-9ecb-4f3a-917d-6fc12e840e81 -->
### 2.1 包边界纪律

<!-- block-id: 45862611-214b-4db5-9028-fd69752b6c91 -->
包可以 import禁止 import`protocol`（无任何运行时依赖）所有`agent-core`protocolReact, Tiptap, DOM, 任何 UI 库`editor-ui`protocol, agent-core 的公共 APIagent-core 的内部模块

<!-- block-id: 280f6662-34e9-4c3e-bd82-de91a3dd27a0 -->
强制执行方式：

<!-- block-id: 30432182-33d0-4b2d-a2f3-09e371d4e385 -->
- **V1.0**：包物理隔离 + tsconfig project references + code review 把关；不引入额外 lint 配置

- **V1.1**：引入 ESLint `eslint-plugin-boundaries` 或 turbo boundary 检查，CI 在 PR 时自动拦截违规导入

<!-- block-id: 5453c51a-0fc9-4c70-bd9f-4cb9e090096b -->
### 2.2 通信机制

<!-- block-id: 1cb6de74-a83f-4b11-ba5b-195d245021f1 -->
UI 与 agent-core 通过四种方式交互：

<!-- block-id: e2ffcc08-2222-412c-b18b-05f26d00ead3 -->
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

<!-- block-id: 129f4d97-23fd-4597-b8f0-48ae1029caae -->
**这是 agent-core 的唯一公共门面**。UI 层不能访问 agent-core 的任何其他 API。

<!-- block-id: ea6776bb-8a99-4304-92a9-2f5b73e15f50 -->
---

<!-- block-id: 46e808b2-62b8-45b1-8f13-863d7983a858 -->
## 3. 协议层 (protocol)

<!-- block-id: 66ba8600-753e-4229-978f-0ccd68179708 -->
整个协议层 ~150 行 TypeScript，无运行时代码。

<!-- block-id: 14ba24a6-fee2-4be8-88a4-ec6453504789 -->
### 3.1 Document 模型

<!-- block-id: 5211e844-901e-4aee-94af-c6a7ceaf2d64 -->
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

<!-- block-id: 53a4177a-5ac4-4be5-857a-c677c65f8bd8 -->
### 3.2 设计取舍

<!-- block-id: f4cf40ea-77a6-4b77-8dff-75e9526ec850 -->
- `meta` **用数组而非对象**：要保留顺序、要存 origin、要支持 label

- **所有 value 都是 string**：MVP 不区分类型，避免过早抽象

- **block content 是 Markdown 字符串而不是 ProseMirror JSON**：Markdown 是事实标准，agent 不应该知道 Tiptap 的存在

- **大纲只支持两级**：H1 / H2，UI 简单，覆盖 95% 场景

- `createdAt` **/** `updatedAt` **用 unix ms**：跨平台序列化无歧义

- **序列化函数放在 agent-core 而非 protocol**：`parseDocument(md): Document` 与 `serializeDocument(doc): string` 依赖 unified + remark，会破坏 protocol 的"零运行时"承诺。放在 `agent-core/src/serialization/` 既保 protocol 纯净，UI 层也无需直接调用（保存/加载由 Tauri 后端发起，前端通过 dispatcher 桥接）

<!-- block-id: ed535b8f-1563-44fa-a822-caef0bc3986a -->
### 3.3 Command 类型

<!-- block-id: df0ce89b-9934-4579-8fcd-ec0e36de3bd3 -->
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

<!-- block-id: 305b7818-c51c-4f6b-8dd8-ddaaebb19e27 -->
不包含 undo/redo（UI 层职责）和 save/load（Tauri 宿主职责）。

<!-- block-id: 345968a3-5263-4e81-a73e-122b5f9f54be -->
### 3.4 Event 类型

<!-- block-id: 7e812fc1-2c4f-4380-b054-a00e8c12daaa -->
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

<!-- block-id: 610b8562-8831-4ffd-80d9-66facc8fdb30 -->
**流式生成 + Patch 协同语义**（WriterAgent 续写 / 改写时遵循）：

<!-- block-id: d74d2ac8-f68f-43f3-8cfb-82220134d9b9 -->
1. WriterAgent 收到命令后**先发** `{ type: 'patch', patches: [{ op: 'block.insert', block: { id, content: '', origin: 'ai-pending', ... }}] }`

2. 流式生成期间持续发 `{ type: 'stream-token', commandId, token }`；UI 把 token 实时追加进该 block 的 Tiptap 视图，**不发 patch、不写 Zustand**

3. 生成结束发 `{ type: 'stream-end', commandId }`；UI 此时一次性把累积文本写回 Zustand

4. 用户点 ✓ 接受 → UI 发 `{ op: 'block.replace-content', blockId, newOrigin: 'user', asPending: false }`（newContent 省略，仅落定 origin）

<!-- block-id: 60a10325-d60d-42cd-b614-8b8a50ea0f81 -->
这样 **stream-token 不与 patch 竞争真值**：patch 决定块的存在与最终结构，token 只在 UI 视图层流动。

<!-- block-id: d81dce1c-6293-48d9-97d5-e3894ea9cfe3 -->
### 3.5 Patch 类型

<!-- block-id: bcacfe5b-df36-43ba-9283-0d2f3db4c496 -->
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

<!-- block-id: cd8c15f1-42a5-4ce4-ae71-92e50204931c -->
`asPending` 字段：决定改完后是 ai-pending 还是直接 user。Agent 输出的 patch 通常 `asPending: true`，UI 层在用户确认后发出 `asPending: false` 的 patch 落地。

<!-- block-id: cfb6524a-4c06-4430-8a00-d05269ef8ecd -->
**设计原则**：宁可一个 op 多几个可选字段，不要把同一概念拆成多个 op。

<!-- block-id: 7fd5cbef-85c6-4f00-b170-c683122a4a9b -->
- `block.replace-content` 可以**只改 origin 不改内容**（`newContent` 省略），这覆盖了原 `block.set-origin` 的全部用途

- `meta.set` 是 upsert，覆盖了原 `meta.add` 与 `meta.update-value`

<!-- block-id: 81c65978-12db-428c-9c03-95bd4f849849 -->
---

<!-- block-id: 628d3a41-6cf6-4b8a-9407-c90a0050eecf -->
## 4. Agent 内核架构 (agent-core)

<!-- block-id: 10f164d6-afeb-44f0-ab68-aa34284bcfe7 -->
### 4.1 主控 Dispatcher

<!-- block-id: 684f2ee5-8571-4038-af18-6352d09ce8cc -->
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

<!-- block-id: dac258fb-97b1-4a0a-8010-f215a7eb39c2 -->
主 Dispatcher 的职责：

<!-- block-id: 8da307fc-eafa-4a98-b547-c6cac2405b27 -->
- 接收 Command，决定路由到哪个 Subagent

- 注入共享上下文（meta, outline, recent signals）

- 接收 Subagent 输出，校验 patch 权限后发布事件给 UI（见 §4.5 工具权限策略）

- 维护行为感知 session

<!-- block-id: f0c3481c-37e2-47ac-83ad-8b581a25b9c7 -->
### 4.2 Subagent 清单

<!-- block-id: e1d4edf2-104c-40c3-9fff-09946ffacea7 -->
Subagent处理的命令模型 tier工具权限WriterAgent`continue`, `rewrite`, `ghost`medium（continue/rewrite）/ small（ghost）只读文档，输出 block patchCoherenceAgent`coherence-check`large（按需）只读全文，输出 issuesMetaAgent`propose-meta-fields`medium只读文档+信号，输出 meta patchOutlineAgent`init-outline`, `refine-outline`medium输出 outline patch

<!-- block-id: b96ac8e5-5f7a-4a30-a74a-b59099fd6695 -->
**说明**：

<!-- block-id: d9fdb688-de66-4f75-8335-02f45f09a320 -->
- WriterAgent 把续写、改写、ghost 三种"写正文"任务合在一个 agent 里，仅按命令类型选择 tier 与是否输出占位文字，system prompt 共享。

- V1.0 行为感知是规则引擎（不调 LLM），见 §4.7，**不属于 subagent**。V1.1 引入 LLM 兜底时再评估是否抽出 BehaviorSubagent。

<!-- block-id: e74c713e-ccdf-4a46-bedf-7b5e0ec58248 -->
### 4.3 Subagent 接口契约

<!-- block-id: 6c0d1d50-b085-4794-8e6b-155da271cee3 -->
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

<!-- block-id: 9536624a-bae6-4dea-841d-21f76cde3ce3 -->
权限由 Dispatcher 在 patch 发出前内联校验（见 §4.5 工具权限策略），违者直接拒绝。

<!-- block-id: 38964af1-04bf-4c20-93bc-a66fb5c1e731 -->
### 4.4 Skills 加载与注入

<!-- block-id: 13afb220-ca5e-4cfd-aa1a-a4f509366b63 -->
每个 Skill 是一个 `.skill.md` 文件：

<!-- block-id: 7e302443-7c47-476c-9ce5-56fe92142d34 -->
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

<!-- block-id: f4c4ad27-969b-4aa6-bb0b-0550101e813c -->
**V1.0 不引入 SkillsEngine 抽象**，仅两个纯函数：

<!-- block-id: dc2e72da-5c4f-4c19-886e-ab45cc0277d0 -->
```typescript
// 扫描目录、解析 frontmatter，返回索引（含正文）
function loadSkills(dirs: string[]): Skill[]

// 拼装为可注入 system prompt 的字符串
function formatSkillForPrompt(skill: Skill): string
```

<!-- block-id: c8b61747-5c9b-47b4-89fc-df3c387bf435 -->
加载流程：

<!-- block-id: 01b00a2c-918a-4e65-9595-47457b610655 -->
1. 应用启动时调用 `loadSkills([builtinDir, '~/.editor/skills/'])`，结果存入 Dispatcher

2. Onboarding 选模板时按 `name` 选中对应 Skill

3. Subagent 调用 LLM 前把 `formatSkillForPrompt(skill)` 拼到 system prompt 里（见 §4.8 第 2 段）

<!-- block-id: 5e4179fe-194f-4bf4-a209-869a03c94b44 -->
V1.2 引入第三方 Skill marketplace 时再考虑抽出 SkillsRegistry / 校验流水线等。

<!-- block-id: 1f354ce2-2683-4d15-b5c3-fecd14f75f46 -->
### 4.5 策略与守卫 (Policies & Guards)

<!-- block-id: eed3ba72-83e9-4bde-a373-b4f3266614ba -->
确定性逻辑，**不依赖 LLM**，用于强制 Patch 与行为采集的规则。

<!-- block-id: 7824b913-9817-44ee-84fe-381234209c35 -->
**V1.0 不引入通用 Hook 引擎**——5 条策略各归各家，作为相应组件的内联检查。等到 V1.2 公开 Subagent 插件 SDK、第三方 Subagent 数量增加时再抽统一抽象。

<!-- block-id: 5b492aac-133e-4d9f-bf71-78db9d9b4aa8 -->
策略归属触发点作用字段上限MetaAgent 内联propose-meta-fields 生成 patch 前Meta 字段 ≥10 时不再提议新增排除列表MetaAgent 内联propose-meta-fields 生成 patch 前`excludedMetaKeys` 命中的字段不再提议工具权限Dispatcher 内联apply patch 前校验 patch op 是否在 Subagent 的 toolPermissions 之内，违者拒绝防抖触发BehaviorTracker 内部after.user.edit累积 30 编辑或 3 秒空闲触发 inferPreferencesToken 预算——推迟到 V1.1（见 §10.1）

<!-- block-id: f28fc07e-048b-4c17-8450-62518470b6ec -->
**实现要求**：每条策略都要可单独单元测试（输入 → 决策），不依赖事件总线。Dispatcher 与 Agent 之间的 patch 流通过纯函数 `validatePatch(agent, patch) → ok | reject(reason)` 串起即可。

<!-- block-id: bbfc5fa8-1d69-4f4d-9734-8d421984cb21 -->
### 4.6 模型路由

<!-- block-id: 5c110eb3-68ff-485c-96af-f33aa44db4c0 -->
```typescript
function routeModel(
  tier: 'small' | 'medium' | 'large',
  settings: Settings
): { modelId: string; provider: 'openrouter' }
```

<!-- block-id: 13090013-06ff-4e0f-b505-444609c60ae1 -->
纯函数，不维护实例状态；配置从 settings store 读取，用户可在设置里为每档选具体模型 ID。

<!-- block-id: 691574d0-9b1a-4836-bf9c-e3f01548b5d4 -->
默认配置（用户可改）：

<!-- block-id: b0332456-fd9c-4484-ba3a-ea2e0b60dc3f -->
Tier推荐模型示例small`anthropic/claude-haiku-4.5` 或 `meta-llama/llama-3.1-8b-instruct`medium`anthropic/claude-sonnet-4.6`large`anthropic/claude-opus-4.7`

<!-- block-id: 22752f1e-7dd9-4b8b-9f38-97ae77ab7d66 -->
### 4.7 行为感知循环

<!-- block-id: c3842628-9813-4e48-b60d-6f287cde2195 -->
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

<!-- block-id: c21a0d97-0c8f-4122-b2f4-fac3be526a6b -->
推断时机（由 DebounceHook 触发）：

<!-- block-id: 5a96ac4f-a17c-4a74-8fe4-88553ee3ded0 -->
- 累积 30 编辑事件

- 用户停顿 ≥3 秒

- 连续 ≥2 次拒绝 AI 输出（强信号）

<!-- block-id: fbe5b135-3992-495b-b0bd-6d3610ce3021 -->
### 4.8 Prompt 拼装管道

<!-- block-id: f8eebad2-0424-45b0-a3fa-5fd251002f10 -->
每次 Subagent 调用 LLM 时，拼装顺序为：

<!-- block-id: 1cf78ffe-9b87-483c-b18c-55a6e4bb85ed -->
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

<!-- block-id: a002d24f-6fe3-4dad-8c38-efd15e929478 -->
权重原则（在 prompt 模板里通过措辞强调）：

<!-- block-id: 6f6666fb-6d0f-484d-98f4-067b83970d15 -->
> **显式 Meta 契约 > 显式指令 > 隐式偏好**

<!-- block-id: 4610a4f9-bc2d-4f3d-92d5-ecff9112dd02 -->
Token 预算（默认）：

<!-- block-id: 68fc0c74-cddb-4026-8b57-5c3f874bf82f -->
部分预算meta + outline intent≤ 500 tokens上下文≤ 4000 tokens（超出走层级摘要）references≤ 2000 tokens隐式偏好≤ 200 tokens显式指令≤ 300 tokens

<!-- block-id: 15fd8251-04f1-4ae5-98ac-f77c966270ce -->
---

<!-- block-id: 389a871e-f6b0-45b2-ba5c-5c9fee2b0621 -->
## 5. UI 层架构 (editor-ui)

<!-- block-id: 8d5760e0-3f41-4af7-8d47-32b5f302b716 -->
### 5.1 模块划分

<!-- block-id: dab0c719-9782-42f2-b99d-0cc0487d7e86 -->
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

<!-- block-id: fc3a3b46-d6c0-4f65-8a11-87c60334d44a -->
### 5.2 Tiptap 自定义扩展

<!-- block-id: bd9b4c2b-1823-4bd7-b14d-0cd8711e5972 -->
**ThreeStateMark**：用 ProseMirror Mark 实现三态视觉

<!-- block-id: 28b54bbb-0e4f-40dc-9e31-81c628a340af -->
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

<!-- block-id: 99a49730-8fbe-450f-9551-1211fed14160 -->
### 5.3 状态管理职责划分

<!-- block-id: 14f93334-1535-4b5c-8df6-8f189f0c311f -->
状态类型由谁管理文档树 / 光标 / 选区Tiptap 内部文档镜像（Document 对象）Zustand `useDocumentStore`Meta Panel 折叠、当前选中节、Modal 显示Zustand `useUIStore`用户设置Zustand `useSettingsStore`（持久化到 Tauri 文件）

<!-- block-id: 689fa7b2-a029-4506-a38e-2041b6ac6fde -->
**关键约束**：不要把 Tiptap 状态同步进 Zustand，否则陷入双向绑定地狱。

<!-- block-id: 03b9e053-848c-419a-8dd6-baf2de8e5fb2 -->
### 5.4 Patch 应用流程

<!-- block-id: 78233145-b00d-4ea4-9a48-633eb88963e4 -->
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

<!-- block-id: 83600a4f-9ece-4053-b4c8-2a6416931a6c -->
### 5.5 数据真值与同步流

<!-- block-id: 55fb740a-ac21-4b87-98be-c669d82d53b1 -->
层角色写入路径磁盘 `.md` 文件**持久化真值**仅 Tauri 后端 commands 写入Zustand `useDocumentStore.document`内存镜像 + 未保存编辑所有 patch、所有用户键盘修改最终汇集到此Tiptap 内部文档渲染态应用启动 / patch apply 时从 Zustand 派生；用户键盘事件直接更新此态

<!-- block-id: b377b044-d874-49a3-8fd8-fa006edc38b4 -->
**同步规则**：

<!-- block-id: 2bee9861-ff07-4743-9e8d-7fa3f1ec8db6 -->
- **加载**：Tauri `read_document(path)` → Markdown 字符串 → `parseDocument()` → 写入 Zustand → Tiptap 从 Zustand 初始化

- **用户键盘输入**：Tiptap 直接更新 → `200ms` 防抖 → 反写 Zustand（仅 body / 三态 mark；不直接同步 Tiptap 内部状态）

- **Agent patch**：Dispatcher 发 patch event → `applyPatch` 同步更新 Zustand 与 Tiptap（Tiptap 通过 commands API 改）

- **流式 token**：仅追加进当前 ai-pending 块的 Tiptap 视图，**不发 patch、不写 Zustand**；`stream-end` 后由 UI 一次性把累积文本写回 Zustand（见 §3.4 末尾）

- **保存**：Cmd+S → 读 Zustand → `serializeDocument()` → Tauri `write_document(path, md)`

<!-- block-id: 4c391120-5bf0-4956-941e-cfec919b9904 -->
**关键约束**（重述 §5.3）：不要把 Tiptap 内部状态双向绑定进 Zustand。Tiptap 是 body 层面的"事实标准"，Zustand 只在防抖事件触发时读快照。

<!-- block-id: 5fb75c8e-c761-4696-9892-3119358ec5f9 -->
---

<!-- block-id: cb86e11e-596d-46e3-9060-d2bf3ed27492 -->
## 6. 项目结构

<!-- block-id: e196eb5b-270c-4d00-8546-d11b0fa8b69a -->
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

<!-- block-id: 4ff4cfca-16a7-4748-8fe7-55eecaa9f868 -->
---

<!-- block-id: da69b2de-8161-4050-9365-5695ad6b2e81 -->
## 7. 数据持久化

<!-- block-id: f21c1856-fc95-4450-99a4-07f3dfa9da68 -->
### 7.1 文档存储

<!-- block-id: 397d7686-e430-4e58-a5f9-3f812279238a -->
每篇文档 = 一个 `.md` 文件，YAML frontmatter + Markdown body：

<!-- block-id: e4d53155-1258-400b-890e-9d557953eac5 -->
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

<!-- block-id: c1839e55-b778-4bda-8db9-0adbafed8be7 -->
**三态持久化规则**：

<!-- block-id: ab643f55-c3d3-4e3e-8f3e-0068d69bafe1 -->
状态持久化方式`user`默认。body 段落前一行写 `<!-- block-id: xxx -->` 单行注释`ai-accepted`同上写 block-id 注释；同时 frontmatter `ai_accepted_block_ids` 数组列出该 id`ai-pending`**永不持久化**。仅活在内存 + Tiptap mark；用户离开应用 = 丢弃，符合"AI 提议、用户确认"语义

<!-- block-id: 77319475-7285-4e02-a3d3-12befa4bb147 -->
**优势**：

<!-- block-id: 10df5feb-0a2a-4929-9df8-8ec398bf18d0 -->
- body 不再嵌套范围注释（嵌套 + Markdown 段落分割易出 bug）

- 关闭 / 崩溃不会留下"半接受"状态

- Git diff 友好：纯文本变化 + frontmatter 列表变化清晰可读

<!-- block-id: d422a206-4191-4d4f-a247-05ca976ae6bd -->
**导出**：去掉 `<!-- block-id: ... -->` 单行注释 + 删 frontmatter 即可，不需要扫描嵌套范围标记。

<!-- block-id: f054d5cb-e6a3-4c93-8c1e-df21952678de -->
### 7.2 应用配置

<!-- block-id: 67566993-5efd-464a-94a0-2bc55df5e96c -->
`~/.editor/`（跨平台路径由 Tauri `app_config_dir()` 提供）：

<!-- block-id: 54cef618-d662-4602-881f-67d8b54868e7 -->
```
~/.editor/
├── settings.json         # 主题、快捷键等
├── skills/               # 用户自定义 Skills
│   └── *.skill.md
└── recent.json           # 最近打开文件
```

<!-- block-id: 9d278f6b-15d9-4b2d-b842-4accd1200874 -->
### 7.3 API Key 存储

<!-- block-id: 1203e5bf-5001-4c4f-a13c-b51512013d6c -->
**绝不**存进 settings.json。用 Rust keyring crate 接系统钥匙串：

<!-- block-id: 82044546-8a7f-4290-92da-8ef089a68369 -->
```rust
#[tauri::command]
async fn save_api_key(provider: String, key: String) -> Result<(), String> {
    let entry = keyring::Entry::new("ai-md-editor", &provider)
        .map_err(|e| e.to_string())?;
    entry.set_password(&key).map_err(|e| e.to_string())
}
```

<!-- block-id: d78980af-a1f6-4029-a6fc-7dfb2540db54 -->
---

<!-- block-id: 77644081-04f0-49d5-851d-4a84aa9afbd7 -->
## 8. 安全与隐私

<!-- block-id: d0ad6ca1-29d4-4fa8-b071-bad701a92e7e -->
### 8.1 数据边界

<!-- block-id: b9b50df3-a6e1-49d8-b8d1-0a9281ba79dd -->
数据边界备注文档正文本地文件用户写作内容，不离机Meta + Outline本地文件（YAML）同上API Key系统钥匙串加密行为信号内存（session 级）不持久化，关闭即清除隐式偏好内存（session 级）同上LLM 调用 prompt发送到 OpenRouter用户必须知情

<!-- block-id: 10178658-196c-4b8f-b752-6f206ee5e181 -->
### 8.2 LLM 调用透明性

<!-- block-id: 6f7b95fa-9d06-4697-8439-5f2713d0879b -->
设置里显示："以下数据会随 LLM 调用发送：当前文档正文摘要、Meta、上下文 N 段、参考文件片段。" 用户可关闭"参考文件片段"等选项。

<!-- block-id: ae7ff770-e130-4b4a-a01c-74ebd2095dc4 -->
### 8.3 包边界（再次强调）

<!-- block-id: 1e1a1005-dcac-409f-b8e2-68ffa674fcf6 -->
任何包的 `package.json` 都不得违反第 2.1 节的边界规则。V1.0 通过 code review 把关，V1.1 起由 CI 自动拦截违规导入（见 §2.1）。

<!-- block-id: 2f4e433c-fbb0-4354-82f1-204e70e160af -->
---

<!-- block-id: 17eb1ef5-4b14-41e5-a48c-0e63b633f1cd -->
## 9. 构建与发布

<!-- block-id: d3c07b42-0b85-4dae-9918-eee3ead1ee6b -->
### 9.1 开发命令

<!-- block-id: 63897527-fdf8-42b8-8b37-4ca39620fcd6 -->
```bash
pnpm install              # 安装所有依赖
pnpm dev                  # 启动 Tauri 开发模式
pnpm test                 # 跑所有包的测试
pnpm build                # 构建三个包
pnpm tauri build          # 出当前平台二进制
```

<!-- block-id: db4483de-2d3a-4805-80d4-9349cac4587b -->
### 9.2 CI 流水线

<!-- block-id: fd854d13-6bf7-4bbf-8a33-188dcc13d01c -->
GitHub Actions，三个 workflow：

<!-- block-id: d217f876-3d01-4686-9b8b-41d718fa126c -->
1. **PR check**：lint + test + build（三平台 matrix）

2. **Release**：推 tag 时触发 tauri-action，三平台 build + 发 Release

3. **Skills validation**：检查 PR 中的 .skill.md 文件格式合法

<!-- block-id: 82a7c72c-7bfa-42eb-b3b3-e5b406cd1eca -->
### 9.3 版本号

<!-- block-id: ae0027db-e794-4595-b612-187d77b08586 -->
Semantic Versioning：

<!-- block-id: a08dcb31-c976-4ce7-a0a8-e3ad62121a14 -->
- v0.1.x：MVP 期

- v0.2.x：功能完善

- v1.0.0：正式发布

<!-- block-id: 570d389e-53c4-4395-98be-f719ab88e3f9 -->
### 9.4 签名策略

<!-- block-id: bdb68e7b-3e5b-400b-b995-3538707f2c6b -->
- macOS：开源项目走"未签名 + 用户右键打开"路线，省每年 $99

- Windows：不签名也能跑，首次启动有 SmartScreen 警告

- Linux：AppImage 无签名需求

<!-- block-id: 97192ded-b9e0-4a54-9240-294442ecbfe3 -->
---

<!-- block-id: 9b0d47ff-97cb-4375-801e-0d44faeea9f5 -->
## 10. 演进路径

<!-- block-id: 9d1aba2e-7a3c-45b8-acce-989f5e9cc721 -->
### V1.0 MVP（当前）

<!-- block-id: 9845d64f-7320-48f6-8577-68b79073d071 -->
- 单 Dispatcher 调度 4 个 Subagent（WriterAgent / CoherenceAgent / MetaAgent / OutlineAgent）

- 模型路由仅 small/medium 两档实际使用

- 内置 5 个 Skills

- 行为感知规则引擎，无 LLM 兜底

<!-- block-id: 2264287b-8e7a-4d01-9bd8-04e139a3681f -->
### V1.1（发布后 1-2 月）

<!-- block-id: 59ec6bcf-a185-486c-a202-671b10fd6223 -->
- Coherence Agent 改异步后台运行

- 行为感知加入 LLM 兜底（模糊模式时调用 small tier，届时评估是否抽出 BehaviorSubagent）

- 改写支持分句采纳

- Markdown 导出选项细化

- RAG 支持大文件参考

- Token 预算守卫（月度告警，对应原 TokenBudgetHook）

- 引入 ESLint boundaries / turbo boundary 检查，强制三层包边界

<!-- block-id: 40213b12-c956-421f-9608-8cdf193cfb58 -->
### V1.2

<!-- block-id: 34447f5c-d64f-459a-bcaf-2ee2100e087f -->
- 公开 Subagent 插件 SDK，社区可写自定义 Subagent

- 支持本地模型（Ollama 桥接）

- Skills 仓库（社区贡献）

<!-- block-id: 4c051c00-74dd-4e04-aa5a-c074a7659984 -->
### V2.0+（探索中）

<!-- block-id: 34821105-c727-4bea-b5af-ac35f67e49b8 -->
- Web 版（共享 protocol + agent-core）

- VS Code 插件（同上）

- 多人协作（Yjs）

<!-- block-id: 974d0c7b-c43e-46cd-b3f1-01e87628d55b -->
---

<!-- block-id: 793005f8-8985-4dbb-b56c-637e0061082b -->
## 11. 附录

<!-- block-id: b2ea2505-5da3-4942-86b1-4628c92e4485 -->
### A. 术语表

<!-- block-id: 4646a10a-bf56-4874-ae71-dd8d8dc4e8ef -->
术语含义Block文档中的一个内容块（段落、标题、列表等）Section大纲的一节MetaField元信息字段Origin内容来源（user / ai-pending / ai-accepted）PatchAgent 提议的文档修改Skill一个 .skill.md 文件，包含某类文档的写作准则Subagent处理特定类型任务的 AI 代理Hook事件驱动的确定性脚本Tier模型分级（small / medium / large）

<!-- block-id: d91831ee-6ced-4a4e-a492-9d49a18207fb -->
### B. 关键决策记录

<!-- block-id: 24cb4945-cc40-4d73-bd19-06ffd63c1701 -->
决策时间理由选 Tauri 不选 Electron立项体积、内存、安全性仅接 OpenRouter立项简化 LLM 集成，一个接口打天下三层包结构立项解耦，未来 Web/CLI 复用Meta Panel 动态 schema立项通用写作工具不能锁死字段Tiptap 不选 Lexical立项生态成熟度、文档质量Skills 复用 Anthropic 格式立项跨工具兼容、社区生态不引入 LangChain立项Agent 调度逻辑 ~200 行 TS 写完，避免锁定Block content 用 Markdown 而不是 PM JSON立项Agent 不应知道 Tiptap 存在不做时间线快照系统立项undo/redo + Git 已足够Subagent 6 → 4（Ghost+Generation 合并；BehaviorTracker 不算 Subagent）2026-04-26V1.0 行为感知不调 LLM；ghost 与 continue/rewrite 仅 tier 与是否输出占位文字不同，prompt 共享不引入通用 Hooks 引擎2026-04-265 条策略各自归位（Meta/Dispatcher/BehaviorTracker），V1.2 公开插件 SDK 时再抽Skills 不引擎化，仅两个加载函数2026-04-26MVP 无需注册表 / 校验流水线Patch 算子 7 → 5（meta upsert；block.replace-content 兼容仅改 origin）2026-04-26收敛为最小完备集，applyPatch 少 2 个 caseai-pending 不持久化；ai-accepted 走 frontmatter 列表 + body block-id 单行注释2026-04-26避免 body 嵌套范围注释、避免半接受状态、Git diff 友好序列化函数放 agent-core 不放 protocol2026-04-26protocol 严格保持零运行时；UI 通过 dispatcher 间接使用ModelRouter 类 → 函数2026-04-26无实例状态，纯查表ESLint boundaries 推迟到 V1.12026-04-26V1.0 包物理隔离 + code review 已足；少维护一份 lint 配置流式 token 不与 patch 竞争真值2026-04-26patch 决定结构 / origin；token 只在 UI 视图层流动

<!-- block-id: 047535e5-bfff-422d-a75d-041b52feb82c -->
### C. 参考项目

<!-- block-id: 81400124-dd1d-4004-b051-53cc75ce1015 -->
项目借鉴点Novel.shTiptap + AI 自动补全的交互模式MarktionTiptap + Vercel AI SDK 集成模式vmarkTauri + Tiptap 桌面端架构CursorTab 续写 / Ghost text 交互Claude CodeSkills + Subagents + Hooks 三件套架构

<!-- block-id: 1eb3f1be-7895-441a-b0a4-8d0e48e4afc2 -->
---

<!-- block-id: 709b5bf3-39c9-4248-ba67-8cae1dee2abf -->
## 12. 文档版本

<!-- block-id: 19c111d1-6e4b-4a8c-af72-12b32314eac0 -->
版本日期变更v0.12026-04立项稿v0.22026-04-26精简审查：Subagent 6→4；移除 Hooks/Skills 引擎抽象；Patch 算子 7→5；三态持久化改为 frontmatter id 列表；新增数据真值与同步流；流式 + Patch 协同语义；序列化归属 agent-core；架构原则 6→4；ModelRouter 改函数；ESLint 边界检查推迟 V1.1
