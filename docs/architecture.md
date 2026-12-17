# 技术架构

## 模块

| 目录                                 | 职责                                                     |
| ------------------------------------ | -------------------------------------------------------- |
| `packages/figma-plugin/src/ui`       | React 聊天界面，连接本地服务，转发插件消息               |
| `packages/figma-plugin/src/main`     | Figma 主线程入口，串行执行与页面校验                     |
| `packages/figma-plugin/src/renderer` | 稳定键更新、页面生成、静态流程箭头                       |
| `packages/figma-plugin/src/legacy`   | 有来源标注的原项目基础操作                               |
| `packages/runtime/src/engines`       | Codex / Claude Code / Cursor 适配器、能力目录和 CLI 状态 |
| `packages/runtime/src`               | HTTP/WS、自动连接、CLI 检测、任务日志与取消              |
| `packages/mcp/src`                   | 可独立启动的 stdio MCP，复用旧工具并新增设计工具         |
| `packages/shared/src`                | 设计 Schema、协议类型、校验与合并规则                    |
| `.local/skills`（忽略提交）          | 来源、在线索引、Git 目录元数据和按需下载的版本缓存       |

## 数据流

```mermaid
flowchart LR
  UI[React 聊天界面] <-->|HTTP / MessagePack WS| Host[本地 Agent 主机]
  Host <--> Registry[统一引擎接口]
  Registry <-->|stdio| Codex[Codex app-server]
  Registry <-->|Agent SDK / 本地 CLI| Claude[Claude Code]
  Registry <-->|ACP stdio| Cursor[Cursor Agent]
  Registry <--> API[API 助手适配器]
  API <-->|HTTPS / SSE| Provider[用户配置的模型服务]
  Codex <-->|MCP stdio| MCP[MCP Server]
  Claude <--> MCP
  Cursor <--> MCP
  API <--> MCP
  MCP <-->|MessagePack HTTP| Host
  UI <-->|postMessage| Main[Figma 插件主线程]
  Main <--> Canvas[Figma 画布]
```

本地服务拥有监听端口。MCP 只是本地服务的客户端，不自行竞争端口。浏览器预览没有 Figma API 权限，必须连接真正的插件后才能写画布。

自定义助手的公开配置由 `runtime/api-assistants.ts` 管理，密钥存入系统凭据服务。`engines/api-client.ts` 处理请求和流式协议；`engines/api.ts` 管理工具循环、取消及本地上下文。CLI 适配器仍只使用各自原生协议。具体协议和附件限制见 [自定义 API 助手](custom-api-assistants.md)。

## 项目设计规范的生命周期

`begin_design_task` 绑定会话和项目，返回 `designSystem`，包括平台、保真度、当前版本、参数、设计方向和原生绘制能力。Runtime 根据已有项目、预览快照和平台基础值初始化。OP 可以沿用本机已有主题。对未指定品牌的设计提供 OP、App、H5、Web 方向。灰度原型使用中性基础色。启动任务不批量读技能正文。

| 内部任务工具             | 范围和约束                                                                                           |
| ------------------------ | ---------------------------------------------------------------------------------------------------- |
| `get_design_contract`    | 返回本轮规范、字段来源和已保存的版本摘要                                                             |
| `inspect_design_styles`  | 从当前画布或固定选区统计常见属性，纯网页续改只检查已保存快照                                         |
| `get_component_specs`    | 返回 23 个角色的默认样式及 46 项设计参数。具体变体和状态由节点声明                                   |
| `update_design_contract` | 用当前规范版本作为 `base`，提交部分字段或单独指定 `restore`。读取过的技能才可作为来源                |
| `preview_design_changes` | 在受管项目按屏幕和图层键预检字段、锁定与手改冲突，不写入画布                                         |
| `apply_design_patch`     | 在允许写入的受管项目重新校验后更新，可用空编辑列表传播主题。禁止对固定选区、纯网页任务或只读来源使用 |

这些工具经内部任务的 `/preview` 路由共享，独立 MCP 的公开工具列表保持原有范围。规范修订号取自当次返回结果。保存网页时另用 `read_preview` 的预览版本。任务草稿只在内存中。成功写入受管设计或保存带规范的预览后，将记录按会话和项目写入 `.local/design-projects/<session>/<project>.json`，每个项目保留最近 20 条。删除会话时清理对应目录。只更新原预览数据时保留该版本主题。已经成功写入画布的改动不会因后续网页步骤失败而自动回滚。

`packages/shared/src/design-system.ts` 定义参数校验、角色解析和局部编辑。Figma 按角色生成原生图层，保留显式覆盖。记录最近写入的分组属性指纹，在修改同一属性前核对真实图层。新版本建立指纹前的手改无法完整追溯。预检和执行都会检查缺失、移动和重复键。遇到中断先读 `read_design` 的 `incomplete` 和已有节点，再按原设计标识继续。自动布局的父级变化可能导致子节点自然重排。

HTML 使用画布回读的几何属性、字体和素材，以及项目的 CSS 变量与 Ant Design 控件样式。画布内已有图片使用当前文件有效的 `imageHash`，预览只抓取允许范围内的图片节点。浏览器字体替代、组件的浮层状态与图标仍需实际检查。参数共享无法单独保证像素一致。

### 回读、交付和版本核对

- 同一项目的后续请求可以看到已提交的规范修订号、方向、来源和最近一次交付情况。只读选区、其他项目和普通问答不会隐式创建画布任务。
- 对托管画板，最后一次写入后尚无画布检查时，Runtime 尝试读取实时快照。回读失败显示提示。检查保留最多 12 条明细，单列显式覆盖，避免把设计稿中有意调整的值误当成渲染异常。语义角色用于复用样式，原生组件实例绑定仍需单独实现。
- 预览支持回读单个可见填充、线性及径向渐变、多色标、透明度、图片、实色描边、圆角与首个可见阴影。多重混合、任意图片裁切、复杂效果叠加仍需人工对照。单行定宽按钮依据实际文本测量结果尝试扩宽，保留相邻控件间距，空间不足时返回 `overflow`。
- `task.delivery` 分开记录实际画布写入和预览保存。双交付缺一项会显示部分完成。选中、定位、纯文字声明均无法代替写入。简短的服务额度或登录提示会标记为受限。咨询、待澄清和用户停止分别处理。
- 设置里的“构建信息”对照运行中的 Runtime、磁盘上的 MCP、HTML 渲染器和插件文件、已连接的 Figma 插件。标识由 Git 短提交号与源文件摘要组成。旧组件未上报时显示待核对。插件更新后重新打开开发插件，服务更新后重启 Runtime。独立安装的外部 MCP 以实际运行的版本为准。

## 交互预览

Runtime 管理共享的本机 HTTP / WebSocket 服务，每个预览项目有独立随机路径。所有具备设计权限的引擎都可发现任务工具。助手先用 `get_preview_status` 查看当前会话的项目，分析问题时可直接回答。需要产出时用 `begin_design_task` 指定来源和交付内容，Runtime 校验项目归属、用户限制及固定选区。只有本轮选择 HTML 后才返回详细的交互绑定规范。

新建项目使用独立的 `projectId` 和画板 `designId`。续改已有项目需要精确指定项目。仅修改已保存的网页禁止访问画布。选区生成网页只读对应节点，旧选区只在明确同步该项目时复用。同时交付 Figma 和 HTML 时需要本轮真实画布写入回执才能创建预览。会话删除时清理所属全部预览。旧会话的原始预览沿用原存储标识。

选区预览通过 `studio.preview-source` 按节点 ID 精确读取 Studio 画板。同一 Section 下的已选画板保留彼此之间的连接。普通画板通过 `get_node` 读取可见结构和样式，复杂叶节点使用 `get_screenshot` 保存 PNG。原始文件、页面和节点标识仅用于本地关联，浏览器的 WebSocket 消息与离线文件不附带来源引用。选区预览任务禁止写入画布。

同步时比较画板、控件、数据和主题。内容一致时不新增版本。实时更新通过 `delta` 发送变动画板、排序与交互数据，浏览器发现基准版本不一致时请求完整快照。

`packages/shared/src/preview.ts` 校验键、字段、跳转和弹窗动作。`packages/runtime/src/preview/` 负责版本、冲突检测、权限、服务回收和离线导出。`packages/preview-renderer/` 提供浏览器交互，预览与对话界面分开构建。使用说明见 [HTML 交互预览](interactive-preview.md)。

## 固定选区上下文

`SelectionPicker` 读取 Bridge 持续上报的当前选区；无选区时仅显示提示，多选时由用户勾选最多 32 个节点。`/api/selection/capture` 转发至插件主线程，采集节点 ID、路径、结构摘要与可选预览，不创建临时分组或修改原图层。每条消息最多携带 4 组固定引用，切换画布选区不替换已添加的引用。

`/api/run` 在设计模式下重新检查引用文件、页面与节点。运行期将 `referenceRootIds` 放入宿主生成的编辑范围，插件在执行属性操作前验证整批节点均为引用根或后代；拒绝其他页面、祖先、兄弟节点、整页重建和创建 / 删除操作。预览只供 UI 展示，模型接收结构摘要并按需通过截图工具检查；规划模式不访问画布。

`useComposerDraft` 通过 `/api/composer` 保存当前文件 / 页面的会话、输入、附件和引用。`ComposerStore` 使用本地 `.local/composer-drafts.json`、原子重命名及版本比较拒绝旧窗口覆盖；它属于对话数据，普通配置仍使用 `settings.json`。会话删除同步清理对应草稿。插件短时断线有 10 秒重连等待，重连只接受同一文件 / 页面；旧画布请求失败后必须回读，停止后的任务令牌不能继续调用。

## Codex 集成

每轮由主机启动官方 `codex app-server`，使用真实客户端名称 `figma_agent_studio`。继承用户的模型服务配置与认证；通过子进程参数关闭其他已配置 MCP，只加载本任务的项目 MCP。没有写全局配置。

首次使用 `thread/start`，后续使用持久化的 thread ID 执行 `thread/resume`。stdout 按 JSONL 解析通知和双向请求。最终 assistant item 覆盖同 ID 的增量文本。原始推理内容不会进入 UI；只转发公开摘要。

模型入口通过本地 `/api/models` 调用 CLI 的 `model/list` 和 `config/read`，读取公开目录与有效配置。读取用 maintenance 子进程，不启动推理、不加载 MCP；成功目录缓存 5 分钟，并合并并发刷新。返回浏览器的内容只有模型 ID、名称、支持的推理强度及默认值，不包含 provider 配置或鉴权信息。自定义 provider 的默认模型即使不在 CLI 目录里也保留原 ID，不虚构它支持的强度。

每轮使用实际任务子进程重新读取有效配置并校验选择，通过 `thread/start` / `thread/resume` 的 `model`、`config.model_reasoning_effort` 以及 `turn/start` 的 `model` / `effort` 显式传递，防止恢复旧会话时沿用错误参数。移除原先强制 medium 的启动参数。沿用用户 CLI 的 provider、代理和认证，不增加任何供应商 HTTP 调用，也不写全局 `config.toml`。本轮参数保存在 Run.cliModel，旧记录保持兼容。

Codex 保留 app-server 适配器。另有 Claude Code SDK 和 Cursor ACP 适配器，协议差异只在适配层处理；具体能力、上下文和删除范围见 [多引擎说明](multi-engine.md)。公司代理是否允许调用仍以真实请求为准。

## 本地通信和任务范围

生产服务端口 21998，UI 开发端口 21999，均来自 `bridge.config.json`。Codex 和 MCP 通过 stdio，不额外开放端口。生产构建将 UI 脚本和样式内联，不依赖 CDN。

服务只绑定 IPv4 loopback，保留来源检查。网页、Figma UI 与外部 MCP 自动连接，不再使用用户配对码。WebSocket 首帧用于协议握手，Figma 文件上下文可以晚于握手注册。内部 Agent 的 MCP 使用自动注入的短期任务凭据，任务结束即失效，并固定目标文件、页面和设计 ID；这不属于用户操作流程。带有失效任务凭据的请求不会回退成外部 MCP 权限。

Runtime 检测同一执行环境下三个 CLI 的 `--version`，并在支持时检查登录状态，区分未安装、可启动和启动检查失败。状态随连接与定期检测更新，设置页可手动重新检测。前端分别呈现服务、CLI 和画布状态，不能仅根据 WebSocket 建立就声称模型已连接。

Figma sandbox 跨嵌套 iframe 传递消息，以每个 UI 实例的随机 channelId 对应响应，避免依赖不稳定的 `event.source`。文件上下文和主题恢复独立处理；公共插件无法读取私有 fileKey 时使用文档内稳定标识。

第一版单个主机同时执行一个设计 Agent 任务。Agent 写入期间拒绝外部 MCP 写入，以免同一画布交错更新。插件主线程也串行执行工具请求。

## 生成与恢复

模型调用 `apply_design` 传入结构化页面和节点，Schema 校验后执行，不运行模型生成的任意脚本。先加载字体，之后按稳定键更新受管理节点。未变化的页面跳过更新。节点范围、层级深度和存储大小有界限。

每个任务记录 run ID，每个桥接请求记录 request ID。响应必须来自对应插件实例。断开连接会拒绝待执行请求，停止 Agent，不自动重放可能已经执行的写入。已经完成的图层会保留，部分完成标记可以通过 `read_design` 查看。

这是可恢复的分批执行，不是 Figma 数据库级事务。当前版本不提供跨任务一键回滚；可以使用 Figma 编辑器撤销，也可以先回读后针对性修复。

## 思考和结果

对外展示任务计划、公开摘要、实际工具调用、回复和返回结果。CLI 文件 diff 只代表本地文件变化；画布卡片来自 Figma 执行回执。没有真实节点回执时不会生成“画板已完成”卡片。

## 永久删除与附件生命周期

`HistoryStore.deletePermanently` 先校验整批目标、运行状态与显式确认，再落盘删除意图。随后按 session.engine 调用原生清理（缺少 engine 的旧会话视为 Codex），标记该步骤成功，清理 `.local/tasks/<sessionId>` 后移除项目历史。删除失败不会伪装成功；保留待完成记录用于重试。Codex 已不存在的明确错误视为已完成；其他错误（含旧版不支持接口）继续上报。原有软删除只用于旧数据迁移，不自动永久清除。

附件使用限额 Base64 随发起任务请求传输，服务端保存到会话 / run 独立目录。历史只存元数据，通过有记录匹配的附件端点读取；不会向客户端开放任意路径。图片在各适配器分别转换为 Codex `localImage`、Claude image block 或 Cursor ACP image block，普通文件路径作为用户材料引用交给 CLI。永久删除清理整个任务目录，Figma 画布产物仍保留。

## 在线技能索引与缓存

本地上传复用技能目录与任务快照。`skill-import.ts` 接收 `SKILL.md` 或 ZIP，验证 UTF-8、路径、链接类型和大小，流式限制解压体积；`skills.ts` 校验所有技能的 YAML 后，先写临时目录再原子发布到 `.local/skills/imports/<sourceId>/`。内容摘要作为版本，`local:<sourceId>` 标记本地来源。同一包的多个技能共享资源目录，不复制多份；本地读取不走 GitHub，也不执行脚本。

`/api/skills` 的 `upload` 操作使用文件名与 Base64 内容，成功后广播真实来源状态。导入失败不发布部分来源，同内容包拒绝重复添加。停用仅影响后续快照；卸载检查运行中 Studio 任务的快照，确认没有引用后移除配置与导入副本，保留用户原始文件。GitHub 来源仍沿用保留旧缓存的行为。旧来源没有 kind 时按 GitHub 处理，无需用户迁移。

`skill-github.ts` 通过不检出文件的 Git 浅层过滤抓取获取提交与目录，正文通过固定 SHA 的 GitHub raw 地址读取，避免依赖公共 REST API 额度。不执行 Git hooks、子模块或仓库脚本。支持公开 github.com 仓库；分支和子目录独立校验，拒绝非 HTTPS、凭据 URL、路径穿越及符号链接。

`skills.ts` 管理来源及索引。启动只读取本地配置；首次搜索为尚未建立索引的已启用来源联网建索引，已有索引不自动刷新。索引按市场清单展开选定子目录、合并重复位置、解析 YAML 元信息，并保留跳过无效文件的说明。相同名称通过仓库、提交和文件路径生成的 ID 区分。完整索引成功后才原子替换旧版本。

`search_design_skills` 支持关键词和分页；`read_design_skill` 只接受本任务索引中的 ID，并按固定 SHA 缓存完整技能目录。目录先写入临时位置，完整后原子激活；重复请求合并。根许可证随目录保存；额外参考文件只能来自该仓库同一 SHA 的已知目录。单文件最多 5 MB、单技能最多 25 MB / 1000 文件、每个来源最多 5000 技能。

每轮任务创建索引快照，来源更新、停用、移除只影响后续任务。未索引来源在首次发现时锁定成功获得的版本。旧版本缓存不自动清理。独立外部 MCP 每次调用使用当时的来源版本；Studio 内部任务凭据才提供跨工具调用的任务级快照。

设置通过 `/api/skills` 管理来源、触发索引和下载，`/api/skills/catalog` 浏览目录。后台操作的真实进度通过 `skills.state` 广播。任务凭据不能操作设置接口，只允许 `/skills/search` 和 `/skills/read` 等任务端点；规划模式可读取技能但仍不能操作画布。成功读取生成 `skill.loaded` 事件，记录名称、仓库、版本和缓存命中，不将整份技能正文存入会话日志。

技能中心以启用来源的索引对象组成任务快照。skill-registry.ts 通过 Intl.Segmenter、中日韩混合文本分词、汉字相邻双字和常用设计词扩展生成词项，交给 Orama 检索。精确名称、关键词、名称、描述、路径及阶段参与排序。同名只突出最新导入的本地版本，保留替代 ID。索引替换后新任务按新来源建立检索库，活动快照仍指向原版本。设置页通过 POST /api/skills/match 使用已有索引离线试搜。

design-workflow.ts 将最多六条推荐摘要加入本轮消息，候选数组序列化后最多 3000 个 UTF-16 单元。系统指令不随候选变化。Agent 可通过 begin_design_task 的可选 plan 描述场景、复杂度、模块、状态、阶段和验收项。按交付物校验阶段顺序后，每阶段最多两个候选，整份计划去重后最多八个。旧客户端省略 plan 时按交付物提供基础阶段。search_design_skills 支持 stage，read_design_skill 同时返回依赖顺序、冲突、可选补充和替代项。依赖展开限制为 24 个节点。缺少索引或匹配项时仍继续任务，任何技能都不能修改工具授权。

task-lifecycle.ts 使用 XState 将真实事件映射为 task.phase，终态忽略迟到事件。四种助手共用检索、计划和记录，模型适配器保留各自的对话协议。task.planned 记录交付范围，task.stages 记录分阶段推荐，skill.search 记录搜索结果，skill.loaded 仅由实际读取成功产生。canvas.checked 表示回读请求已返回，不能单凭该事件认定视觉或交互通过。任务完成仍需原有的写入或预览交付检查。

HTML 计划可提交 `plan.requiredActions`。Runtime 在校验和保存前调用 `assessBindings`，通过 `task.coverage` 返回已绑定、明确缺少、待核对和证据类型。明确缺少会阻止本次保存，语句中识别到的潜在遗漏仅作提示。筛选重置需要有效的筛选栏，演示数据重置不能替代。检查按整个预览汇总动作类型，不证明各页每个按钮都能点击。

## MCP 工具声明与调用授权

所有 Figma 工具显式声明真实的读取 / 写入影响，读取工具使用 `readOnlyHint`，修改和删除工具保持写入声明。外部 MCP 客户端继续使用自身授权策略。

具备设计能力的内部任务，在该子进程预授权 `apply_design`、`refresh_annotations`，以及属性、文字、填色、渐变、效果、描边、自动布局和可见性细调。Runtime 强制校验任务凭据、目标文件 / 页面和会话 designId；细调必须显式传入节点 ID，写入前由插件确认节点属于当前会话生成的 Section，含用户新增内容的父容器不能通过此权限整体修改。权限范围由 Runtime 添加到桥接消息，模型参数不能指定其他会话的范围。

旧插件未声明支持归属校验时，自动细调会提示重开新版插件，不会直接放行。规划模式、无任务凭据的独立 MCP、创建原语、节点删除与本地导出不获得新增的预授权。工具仍声明真实写入影响；免确认调用沿用实际的开始 / 完成 / 失败事件和画布回执，不生成虚假成功记录，也不修改全局 Codex 配置。

Codex 0.155.1 通过 `mcpServer/elicitation/request` 发出 MCP 调用授权。Runtime 将本项目 MCP 的无输入授权表单转为真实待确认事件，界面显示请求和参数；“允许本次 / 拒绝”按协议返回 `action: accept / decline`，不沿用命令审批的 `decision` 字段，也不持久化授权。未支持的其他交互类型会明确记录原因，避免无提示地拒绝。

## 会话上下文与规则更新

结果卡片定位使用会话 ID，由 Runtime 按会话保存的 `fileKey` 和 `pageId` 找到当前有效的插件连接。插件重开会产生新的 `instanceId`，不能把历史连接编号当成永久文档标识。优先使用原连接；原连接失效时仅在原文件、原页面存在唯一连接时恢复。定位回执成功后更新会话绑定。文件未打开、当前页不符或多个连接有歧义时给出明确提示，不跳到其他文档。

Codex 续聊用同一个 `threadId` 调用 `thread/resume`，CLI 保留历史上下文。固定规则和选定技能正文在新会话建立时作为开发者指令传入；项目保存其内容摘要，相同内容不再附加到后续消息。规则、技能版本或选定技能内容变化时，通过 `thread/inject_items` 追加一次明确的开发者规则更新；旧会话没有摘要时补发一次。更新失败不写入新摘要，也不冒充更新成功。

每轮输入附带宿主开放的能力、设计偏好、当前项目列表及真实选区。Skills 按需读取并记录实际使用的版本。

渲染契约明确 `apply_design` 的颜色只接受六位 `#RRGGBB`；半透明遮罩使用 `mask` 角色或独立图层的 `opacity`（0–1），旧插件可以用 `set_node_properties` 调整，并检查真实图层。70,000 的限制是序列化后的 UTF-8 字节数，且作用于补丁和合并后的完整设计；分批不能绕过累计容量上限。

## 保真度与标注绘制

Runtime 根据连接、助手工具支持和显式只读要求确定可用权限。Agent 按当前任务选择交付内容，画图时将所选风格写入 begin_design_task 的 style 字段。designPreference 只作为本轮未指定风格时的参考。旧的 mode、outputStyle 和预览生成开关从本地设置中移除，运行记录保留原有信息。

apply_design 支持 vector 节点的路径、描边和宽度，用于可编辑图标。flow.presentation 可选择 arrow / reference。flow-routing.ts 根据实时屏幕边界、其他批注与既有标签计算正交路径，避免跨越页面或重叠线路。安全路径与标签空间不足时使用两个成对引用卡片，保留完整流转信息，并在返回值中给出原因及数量。标签先通过 Figma 字体测量，再计算位置；不使用简单的几何中点漂浮标签。

屏幕与标注同属一个 Section，只有标注组锁定；refresh_annotations 从实际移动后的位置重新计算。核心策略位于 designer-skills 仓库，绘制约束位于工具实现，两者职责不同。修改本地 Skills 源文件不会改写固定提交的缓存；需发布后更新索引才能用于正常远程任务。

## 可选视觉资料与只读检索

新安装只预填 designer-skills。已有安装沿用用户保存的来源和启用状态，升级不补加 UI UX Pro Max。基础推荐目录不包含这项扩展。插件内的四种引擎共用任务索引快照，只有已启用来源的索引包含 `ui-ux-pro-max` 时，任务 MCP 才提供 `search_ui_ux_pro_max`。独立 MCP 保留工具接口，实际读取仍须使用当前有效索引里的技能 ID。

模型可以通过 `search_design_skills` 发现扩展，再按需检索。扩展缺失时，任务继续使用现有设计方法和用户参考。`/skills/patterns` 读取固定版本 CSV，返回候选行、来源版本、检索方式与缺失说明。宿主解析数据并排序，不执行下载的脚本。design-system 查询关联同一产品类型的配色与 reasoning 行。

### 精确参考样式读取

Bridge 的 `get_node` 默认序列化保持轻量。显式传入 `includeStyles: true` 时，在节点的 `style` 中返回可用字体、文本排版、填充、描边、圆角、效果、自动布局、样式引用及组件属性，响应带 `styleDetailsVersion: 1`。混合属性返回 `MIXED`；混合文本最多提供 80 个片段并指示截断。调用方应按代表节点浅层读取，不能把缺失字段当成已验证，也不能把原稿字体名当成当前环境已安装的字体。
