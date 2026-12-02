# Finger · 英文打字练习

一个纯前端的英文打字练习应用：导入符合规范的 `.txt` / `.md` 文档，逐字符敲出来，
实时得到 WPM、准确率、错误数与耗时。没有后端，文件不会离开浏览器。

```
导入文档 → 校验 → 解析成「可打字文本」→ 逐字符比对 → 统计
```

## 环境要求

| 项目 | 版本 |
| --- | --- |
| Node.js | 22 LTS（`.nvmrc` 已固定为 `22`） |
| 包管理器 | npm（随 Node 提供） |

本项目使用 **nvm** 管理 Node 版本：

```bash
cd finger
nvm install 22      # 首次
nvm use             # 读取 .nvmrc，自动切到 22
node -v             # 期望 v22.x
```

## 安装与运行

```bash
npm install         # 安装依赖
npm run dev         # 开发服务器，默认 http://localhost:5173
```

其它脚本：

| 命令 | 作用 |
| --- | --- |
| `npm run dev` | 启动 Vite 开发服务器（监听 0.0.0.0，便于手机同网段访问） |
| `npm run typecheck` | `tsc --noEmit`，strict 模式全量检查 |
| `npm test` | Vitest 跑全部单元测试（121 个用例） |
| `npm run test:watch` | 监视模式跑测试 |
| `npm run build` | 先 typecheck，再产出 `dist/` |
| `npm run preview` | 本地预览 `dist/` |

## 快速上手

1. `nvm use && npm install && npm run dev`
2. 打开页面，**语料库会自动列出 `datasets/` 里的全部文章**（顶部可按标题搜索），点选任意一篇即可练习；若该文件夹不存在，会自动回退到内置语料。也可以拖入自己的 `.txt` / `.md` 文档；
3. 直接开始敲键盘——输入正确变绿，输入错误标红并且**光标不会前进**，必须退格改正；
4. 敲完最后一行弹出总结（WPM / 准确率 / 错误数 / 耗时）。

右上角「设置」可切换深色 / 浅色主题，并在 14–22px 间调整打字区字号；选择保存在浏览器本地。
点击打字区外（或切走窗口）会暂停计时；点回打字区并输入第一个字符后才继续，单纯点击不会恢复。

默认是**游客模式**，与之前一样不保存任何记录；在导入页的「账号」区注册 / 登录后，每次完成的练习（WPM、准确率、错误数、耗时）会按用户保存到本浏览器，退出后仍可重新登录查看。账号不上传云端，请勿使用重要密码。

`samples/` 里还有 3 个合规样例和 5 个故意不合规的样例，可用来观察错误报告长什么样。

### 界面结构

- **导入页**是两栏工作台：左侧是语料库（搜索 + 序号清单，35 篇一屏可扫），右侧是窄栏里的「从文件开始」与「账号」；
  文档规范收进默认折叠的速查栏，不再和主任务抢版面。
- **练习页**是单栏专注模式：顶部会话工具栏（切换文档 / 重新开始 / 设置），其下一条统计带以 **WPM 为主数字**、
  通栏进度条为次要信息，中间打字区固定约 70 字符行宽，底部是快捷键提示与「暂停 / 计时」状态。
  整页不滚动，只有打字区内部滚动。
- 颜色只承担三种语义：绿色 = 已正确、红色 = 打错（阻断）、蓝色 = 当前光标与焦点；其余一律用中性灰阶分层。

## 文档规范

完整规范见 [`docs/document-format-spec.md`](docs/document-format-spec.md)；面向内容作者的用户版见
[`docs/input-authoring-guide.md`](docs/input-authoring-guide.md)（含 4 个可复制模板与提交前自检清单）。
核心要点：

- 只接受 `.txt` / `.md`，UTF-8，≤ 1 MiB；
- 只允许可打印 ASCII + 换行：Tab、中文标点、弯引号、em dash、NBSP 全部拒绝并给出行列定位与替换建议；
- 段落之间最多 1 个空行，行尾不能有空格，单行 ≤ 200 字符，全文 50 ~ 20,000 字符；
- `.md` 采用**白名单**语法：标题、段落、`-` 列表、`1.` 列表、引用、围栏代码块、行内代码、强调、链接、自动链接、转义；
  表格 / HTML / front matter / 脚注 / 公式 / 任务列表等一律报错；
- 链接只保留显示文本，图片整张跳过，代码块原样逐行打字。

## 目录结构

```
finger/
├─ docs/document-format-spec.md   # 文档格式规范 v0.1
├─ docs/input-authoring-guide.md  # 用户版编写指南（模板 / 报错对照 / 自检清单）
├─ datasets/                      # 自动扫描的双语练习语料（缺失时用内置语料）
├─ samples/                       # 合规 / 不合规样例
├─ src/
│  ├─ data/library.ts             # 语料库扫描与内置回退
│  ├─ domain/                     # 纯 TypeScript，零 React 依赖，可单测
│  │  ├─ constants.ts             # 限额与错误码
│  │  ├─ errors.ts                # DocError 结构与排序
│  │  ├─ import/                  # 扩展名 / UTF-8 解码 / 导入流水线
│  │  ├─ validate/                # 字符白名单、结构规则、文档校验
│  │  ├─ parse/                   # Markdown 子集 / 纯文本 → 打字文本
│  │  └─ typing/                  # 打字引擎（纯 reducer）与统计
│  ├─ ui/                         # React 组件与格式化函数
│  ├─ App.tsx                     # 导入页 ↔ 练习页
│  ├─ main.tsx
│  └─ styles/global.css
└─ tests/                         # Vitest（node + jsdom）
```

分层原则：`domain/` 不 import 任何 React，UI 只消费 `domain/` 的纯函数与 reducer。
因此打字逻辑、校验逻辑、解析逻辑都能脱离浏览器单测。

## 测试与验收

```bash
npm run typecheck   # 0 error
npm test            # 121 passed
npm run build       # dist/ 产出成功
```

测试覆盖的关键点：

| 测试文件 | 覆盖内容 |
| --- | --- |
| `tests/validateDocument.test.ts` | 扩展名、UTF-8 解码、字符白名单、行尾空格、连续空行、篇幅上下限、错误排序 |
| `tests/parse.test.ts` | Markdown 块级 / 行内子集、白名单报错、纯文本解析、黄金样例逐字符断言 |
| `tests/engine.test.ts` | 逐字符比对、阻断式错误、退格跨行、换行跳过、暂停计时、WPM / 准确率公式 |
| `tests/import.test.ts` | 导入流水线各分支（扩展名、编码、空文件、非法字符） |
| `tests/samples.test.ts` | `samples/` 下每个样例的预期结果 |
| `tests/app.test.tsx` | jsdom 渲染真实交互：导入 → 高亮 → 打错标红 → 拦截粘贴 → 重新开始 → 报告错误定位 → 语料库点选 |
| `tests/library.test.ts` | 语料库扫描排序、`datasets/` 缺失时回退内置语料 |
| `tests/bilingual.test.tsx` | 双语识别、译文不参与输入与统计、35 份真实语料全部可导入 |
| `tests/settings.test.tsx` | 主题切换、字号上下限与 localStorage 持久化 |
| `tests/pause.test.tsx` | 点击外部暂停、点回打字区后由按键恢复、失焦不自动恢复 |
| `tests/accounts.test.ts` | 注册 / 登录 / 退出、密码摘要、分用户记录隔离与条数上限 |
| `tests/account-ui.test.tsx` | 账号面板的注册登录退出与记录展示 |
| `tests/finish-record.test.tsx` | 完成时只上报一次练习记录 |

手工验收清单：

- [ ] 拖入 `samples/valid-basic.md` 能进入练习页；
- [ ] 打对变色、打错标红且光标不动，退格后恢复；
- [ ] 行末按 Enter 无副作用，自动跳到下一行；
- [ ] 粘贴 / 拖入文本被拦截并提示，粘贴次数 +1；
- [ ] 切到别的窗口自动暂停，回来后继续计时；
- [ ] 导入 `samples/invalid-*.md` 均被拒绝，并给出 `E007` / `E008` / `E012` / `E013` 的具体定位。

## 已知限制

- 文档只存在内存中，刷新即丢失；
- 只打可打印 ASCII；`datasets/` 里的双语语料会自动识别，中文译文正常显示但不参与输入与统计；
- 列表最多 2 层嵌套，不支持表格、HTML、公式；
- 不做自动修复：所有修改请在源文件里完成。
