# 对话用量与费用（dsh-usage-cost）

> 非官方社区插件，与 DeepSeek 官方无关。AI 辅助开发。

给 DeepSeek Harness（DSH）提供独立的 **累计费用** 与 **本轮费用** 入口。DSH 原生的 Token 用量按钮与弹层保持原样；费用按每次模型请求**实际发生的时间**套用 DeepSeek 的峰时 / 空闲价。只读、离线：不发网络请求、不写文件、不修改模型上下文。

## 安装

要求 DSH `0.3.0-rc.4` 或更新版本（`engines.dsh` 声明为 `>=0.3.0-rc.4`，不设上限；已在 DSH `0.4.0-rc.1` 实测可用）。

打开 **插件 → 添加插件**，输入以下任一项后点“安装”：

- **GitHub 仓库地址**：`https://github.com/SkpC9/dsh-usage-cost`；
- **本地目录路径**：clone 或下载本仓库后选择该文件夹。

安装后在 **插件** 页确认 `dsh-usage-cost` 已启用。

卸载或禁用插件后，DSH 内置控件不受影响，不遗留设置文件或计时器。

## 更新

本插件不会自动更新。发布新版本后（见 [Releases](https://github.com/SkpC9/dsh-usage-cost/releases)），升级方式：在 **插件** 页移除 `dsh-usage-cost`，再通过 **添加插件** 用 GitHub 仓库地址重新安装（本地目录安装的用户请先更新该目录）。DSH 插件页对这类安装没有内置“更新”按钮；移除后重加即是升级。

## 使用

- **累计费用**：输入框下方、DSH 原生 Token 用量按钮旁会多出一个“累计费用 ¥x.xx”标签；点开后是单栏弹层，包含累计 Token 摘要、按模型/时段分段的费用明细、上下文占用等。
- **本轮费用**：每轮已完成回复的操作行里，“用量 … tok”右侧显示“本轮费用 ¥x.xx”；点开可查看本轮 Token 用量、缓存命中、各计费项的单价/用量/金额。
- 两个弹层都支持 Esc 关闭、点击外部关闭；键盘焦点进入弹层并在关闭后归还。
- 在“设置 → 通用设置 → 性能与用量”选择“简洁”时，本插件的两个费用入口隐藏（内置 Token 用量照常显示）。

## 效果预览

以下为插件真实截图（DeepSeek 定价会话，模型名为公开信息）：

![累计费用入口：与内置 Token 用量并列的独立小标签](assets/preview-entries.png)

![累计费用弹层：Token 摘要、按模型与时段分段的费用明细](assets/preview-dialog.png)

“本轮费用”入口在每条已完成回复的操作行里（顺序：复制 → 反馈 → 分支 → 用量 … tok → 本轮费用 → 时间），鼠标悬停在该回复上时显示。

## 配置（可选）

默认无需配置。需要改价、增加自定义模型或改为按完成时间计价时：

### 插件配置页（推荐）

**插件管理 → 点击 `dsh-usage-cost` bundle 名**，简介下方有“费用设置”入口，点击即展开配置表单；或进入该插件行的详情页打开“配置”页。可直接编辑：

- **峰谷时间基准**：按请求开始时间（默认）或按请求完成时间；
- **金额小数位**：0–8 的整数（默认 2，到分）；
- **模型价目**：每行填写模型名（大小写不敏感的子串匹配），以及缓存命中输入、缓存未命中输入、输出各自的空闲价 / 高峰价（元 / 百万 tokens）；勾选“不计价”表示该模型不套用任何价格；
- **额外节假日**：内置节假日表之外的日期（`YYYY-MM-DD`）。

点“保存”后四个字段一次性原子写入；历史用量在读取时按当前配置重新计价，保存后的改动重启 DSH 后生效。若 Host 配置已被别处修改，保存会被拒绝并提示还原后重试。

### 手写配置（cordis.patch.yml）

配置页不可用、或希望把配置纳入版本管理时，可在当前 profile 的 `cordis.patch.yml` 覆盖层加入（不要修改本包自带的 `cordis.patch.yml`）：

```yaml
- id: dsh-usage-cost
  name: '@skpc9/dsh-usage-cost'
  config:
    timeBasis: request # 或 settled
    amountDecimals: 2 # 默认 2 位（到分）；可填 0–8 的整数
    pricing:
      # 覆盖已有模型：hit/miss/out 的每个数组均为 [空闲价, 高峰价]（元 / 百万 tokens）
      deepseek-flash:
        hit: [0.02, 0.04]
        miss: [1, 2]
        out: [4, 8]
      # 为额外模型增加单价；键按模型名的大小写不敏感子串匹配
      my-model:
        hit: [0.1, 0.2]
        miss: [1, 2]
        out: [3, 6]
      # 设为 null 可显式将某个模型标记为未计价
      some-local-model: null
    extraHolidays:
      - '2027-03-01'
```

- `pricing` 会合并到内置表上；修改价格后所有历史样本按新价格重新计算（日志中不保存金额）。
- 四个配置字段都是 volatile：配置页保存即原子写入、无需重启插件进程；保存后的改动在重启 DSH 后生效。无效配置会让插件激活失败并在插件管理页报告原因。

## 计费说明

### 默认价目

单位：人民币元 / 百万 tokens；`[空闲, 高峰]`。数据核对日期：**2026-12-22**，来源：[DeepSeek API 模型 & 价格](https://api-docs.deepseek.com/zh-cn/quick_start/pricing/)。

| 模型 | 缓存命中输入 | 缓存未命中输入 | 输出 |
|---|---:|---:|---:|
| `deepseek-flash` | 0.02 / 0.04 | 1 / 2 | 4 / 8 |
| `deepseek-v4-flash` | 0.02 / 0.04 | 1 / 2 | 4 / 8 |
| `deepseek-v4-flash-vision-exp` | 0.02 / 0.04 | 1 / 2 | 4 / 8 |
| `deepseek-v4-pro` | 0.15 / 0.30 | 4.5 / 9 | 13.5 / 27 |

### 时段

- **高峰**：北京时间周一至周五 **09:00–12:00、14:00–18:00**。
- **空闲**：其余时段，包括周末及中国法定节假日全天。
- 周末全天按空闲价；法定节假日按 2026 / 2027 年公布的日期清单处理，不认识的年份或临时调整可用 `extraHolidays` 补充。
- 时间分界点起点含、终点不含（如 09:00 起进入高峰，12:00 起进入空闲）。

### 一次请求按哪个时间计价？

默认 `timeBasis: "request"`：按每次模型请求的**开始时间**判定（优先取该次尝试流记录中最早的 `time`，无流记录时退回 `step/start` / `llm/retry-started` 时间）。若希望严格按落盘时间，可设 `timeBasis: "settled"`，此时使用携带用量的事件时间。

### token 口径

- 缓存命中输入 = `cacheReadTokens`
- 缓存未命中输入 = `inputTokens + cacheWriteTokens`（`cacheWriteTokens` 按未命中输入价计）
- 输出 = `outputTokens`（推理 token 已包含在输出内，不重复计）
- 同一 Turn 的多次模型步骤、重试各自产生样本；同一尝试追加更新时替换旧样本而非重复累加。会话 token 总量与 DSH 自带的 `tokenUsage` 投影一致。

> 这是按 Session 日志里的真实 token 数计算的**估算费用**，不是 DeepSeek 账单，也不是账户现金余额。仅包含模型 token 费用；独立的 Search / Fetch API 按次费用、文件解析 / OCR、语音、标题生成调用、子智能体 Session 等其他费用不在统计内。内置价目未覆盖的模型（例如本地模型）会明确显示“未计价”，不会用其他模型的价格冒充。

## 参与开发与测试

- 运行测试（Node.js 24，在仓库根目录）：`npm test`（即 `node --test test/usage-core.test.mjs`）。
- 当前**暂不接受 Pull Request**；bug 报告与功能建议请提 GitHub Issue。
- 文件一览：

| 文件 | 用途 |
|---|---|
| `index.js` | Host 入口：向 `ctx.sessionProjections` 注册 `usageCost` 投影 |
| `usage-core.js` | 纯函数：峰谷时段、DSH 用量事件折叠、定价与视图；无外部依赖 |
| `client.js` | Web Client 入口：两个费用入口、统一单栏弹层、配置页、金额格式化与本地化文案 |
| `cordis.patch.yml` | bundle 插入行 |
| `locale/*.json` | 插件管理页标题与描述 |
| `icon.svg` | 原创图标（代币堆 + 时钟） |
| `test/usage-core.test.mjs` | 时段、价格、重试、无定价模型、校验器测试 |

## 已知限制

- 费用是估算值，且只计当前 Session 的模型 token 费用；详见上方 token 口径。
- DSH 内置“本轮用量”弹层没有内容插槽，因此累计费用以独立入口提供；若未来 DSH 提供弹层内部插槽，可以直接迁移进去。
- 本轮费用的视觉位置依赖 DSH 当前操作行的结构（`data-clock="end"` + flex `order`）。若未来 DSH 改动这段结构，入口可能退回槽位默认位置（评价之后、分支之前），届时需要适配并提高 `engines.dsh` 下限。
- 目前只提供简体中文与英文界面文案；切换语言后若出现布局问题，请提 GitHub Issue 报告。

## 许可证

[MIT](LICENSE) © 2026 SkpC9
