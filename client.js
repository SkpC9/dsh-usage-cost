/*
 * Client half of @skpc9/dsh-usage-cost.
 *
 * It is authored directly in the Web module-loader format used by simple DSH
 * plugins: the factory receives the page's shared React / ReactDOM instances
 * and registers two ambient entries:
 *   - conversation.composer.dock: a separate cumulative-cost pill beside
 *     DSH's native Token 用量 pill
 *   - conversation.chat.assistant-actions: this-turn cost pill in the
 *     completed-turn action row (styled right of 用量, left of the clock)
 * No bundle step or external package is required.
 */
window.__ModuleLoader__.load({
  id: '@skpc9/dsh-usage-cost',
  factory(require) {
    const React = require('react')
    const ReactDOM = require('react-dom')
    const h = React.createElement
    const { Fragment, useEffect, useLayoutEffect, useRef, useState } = React
    const NS = 'usageCost'

    const zh = {
      'total.trigger': '累计费用',
      'turn.trigger': '本轮费用',
      'period.offPeak': '空闲时段',
      'period.peak': '高峰时段',
      'dialog.total.title': '累计费用',
      'dialog.turn.title': '本轮费用',
      'dialog.total.stats': '{turns} 轮 · {attempts} 次模型请求',
      'dialog.turn.stats': '{attempts} 次模型请求',
      'tokens.title': 'Token 用量',
      'tokens.cacheHit': '缓存命中',
      'tokens.uncachedInput': '未缓存输入',
      'tokens.cacheRead': '缓存读取',
      'tokens.cacheWrite': '缓存写入',
      'tokens.output': '输出',
      'cost.title': '费用明细',
      'cost.requests': '{count} 次请求',
      'cost.inputHit': '输入 · 缓存命中',
      'cost.inputMiss': '输入 · 缓存未命中',
      'cost.output': '输出',
      'cost.unitPrice': '单价',
      'cost.usage': '用量',
      'cost.amount': '金额',
      'price.unit': '{price} 元 / 百万 tokens',
      'money.yuan': '{value} 元',
      'money.yuanAtLeast': '≥ {value} 元',
      'money.yuanLess': '不足 {value} 元',
      'money.compact': '¥{value}',
      'money.compactAtLeast': '≥¥{value}',
      'money.compactLess': '<¥{value}',
      'amount.unpriced': '未计价',
      'warning.unpriced': '另有 {tokens} tok 未计价（模型不在价目表中）。合计仅含已定价部分。',
      'dialog.contextUsed': '当前上下文已用 {percent}%',
      'dialog.turnContextUsed': '截至本轮，上下文已用 {percent}%',
      'model.unknown': '未知模型',
      'config.rowSummary': '费用设置：峰谷时间基准、金额小数位、模型价目与额外节假日；保存后重启 DSH 生效并重算历史金额。',
      'config.title': '费用设置',
      'config.intro': '历史用量在读取时按当前配置重新计价，日志中不存金额；保存后重启 DSH 生效。',
      'config.loading': '加载配置…',
      'config.unavailable': 'Host 未暴露本插件的可编辑配置（无 volatile 字段或设置服务不可用）。',
      'config.readOnly': '当前配置文档不可写，仅可查看。',
      'config.timeBasis': '峰谷时间基准',
      'config.timeBasis.request': '按请求开始时间',
      'config.timeBasis.requestHint': '每次模型请求流记录的最早时间（默认）',
      'config.timeBasis.settled': '按请求完成时间',
      'config.timeBasis.settledHint': '事件落盘时间',
      'config.timeBasis.note': '北京时间；周一至周五 09:00–12:00、14:00–18:00 为高峰，周末与法定节假日全天空闲。',
      'config.decimals': '金额小数位',
      'config.decimals.hint': '0–8 的整数，默认 2（到分）。只影响显示。',
      'config.pricing': '模型价目',
      'config.pricing.hint': '键为模型名子串（不区分大小写），命中后覆盖内置价目。单位：元 / 百万 tokens。',
      'config.pricing.builtin': '内置价目（deepseek-flash、deepseek-v4-flash、deepseek-v4-flash-vision-exp、deepseek-v4-pro）见 README；此处只填写覆盖项。',
      'config.pricing.model': '模型名（子串）',
      'config.pricing.hit': '输入·命中',
      'config.pricing.miss': '输入·未命中',
      'config.pricing.out': '输出',
      'config.pricing.offPeak': '空闲',
      'config.pricing.peak': '高峰',
      'config.pricing.add': '添加模型',
      'config.pricing.remove': '删除',
      'config.pricing.unpriced': '不计价',
      'config.pricing.unpricedHint': '勾选后匹配该模型的用量显示"未计价"，不套用任何价格。',
      'config.holidays': '额外节假日',
      'config.holidays.hint': '这些日期（北京时间）全天按空闲计价，用于内置节假日表之外的日期。',
      'config.holidays.add': '添加日期',
      'config.holidays.empty': '暂无额外节假日。',
      'config.holidays.remove': '移除',
      'config.save': '保存',
      'config.saving': '保存中…',
      'config.revert': '还原',
      'config.saved': '已保存，重启 DSH 后生效。',
      'config.saveFailed': '保存被拒绝：校验未通过，或配置已被别处修改。请还原后重试。',
      'config.unsaved': '有未保存的修改',
      'config.errors.modelEmpty': '第 {index} 行：模型名不能为空。',
      'config.errors.modelDuplicate': '第 {index} 行：与第 {other} 行模型名重复。',
      'config.errors.priceInvalid': '第 {index} 行：价格必须是不小于 0 的数字。',
      'config.errors.decimals': '小数位必须是 0–8 的整数。',
      'config.errors.dateInvalid': '日期格式应为 YYYY-MM-DD。',
    }

    const en = {
      'total.trigger': 'Total cost',
      'turn.trigger': 'This turn',
      'period.offPeak': 'Off-peak',
      'period.peak': 'Peak',
      'dialog.total.title': 'Cumulative cost',
      'dialog.turn.title': 'This turn cost',
      'dialog.total.stats': '{turns} turns · {attempts} model requests',
      'dialog.turn.stats': '{attempts} model requests',
      'tokens.title': 'Token usage',
      'tokens.cacheHit': 'Cache hit',
      'tokens.uncachedInput': 'Uncached input',
      'tokens.cacheRead': 'Cache read',
      'tokens.cacheWrite': 'Cache write',
      'tokens.output': 'Output',
      'cost.title': 'Cost breakdown',
      'cost.requests': '{count} requests',
      'cost.inputHit': 'Input · cache hit',
      'cost.inputMiss': 'Input · cache miss',
      'cost.output': 'Output',
      'cost.unitPrice': 'Unit price',
      'cost.usage': 'Tokens',
      'cost.amount': 'Amount',
      'price.unit': 'CNY {price} / 1M tokens',
      'money.yuan': 'CNY {value}',
      'money.yuanAtLeast': '≥ CNY {value}',
      'money.yuanLess': '< CNY {value}',
      'money.compact': '¥{value}',
      'money.compactAtLeast': '≥¥{value}',
      'money.compactLess': '<¥{value}',
      'amount.unpriced': 'Not priced',
      'warning.unpriced': '{tokens} tok are not priced because their model is not in the price table. The total covers priced calls only.',
      'dialog.contextUsed': 'Context used so far: {percent}%',
      'dialog.turnContextUsed': 'Context used after this turn: {percent}%',
      'model.unknown': 'Unknown model',
      'config.rowSummary': 'Cost settings: peak/off-peak time basis, amount decimals, model prices and extra holidays; saving reprices history and applies after a DSH restart.',
      'config.title': 'Cost settings',
      'config.intro': 'Recorded usage is repriced from the current settings at read time — amounts are never stored in the log; restart DSH for saved changes to take effect.',
      'config.loading': 'Loading settings…',
      'config.unavailable': 'The Host does not expose editable settings for this plugin (no volatile fields, or the settings service is unavailable).',
      'config.readOnly': 'The settings document is read-only right now; values are shown for reference.',
      'config.timeBasis': 'Peak/off-peak time basis',
      'config.timeBasis.request': 'By request start time',
      'config.timeBasis.requestHint': 'Earliest stream-recorded time of each model request (default)',
      'config.timeBasis.settled': 'By settlement time',
      'config.timeBasis.settledHint': 'Event persistence time',
      'config.timeBasis.note': 'Beijing time; Mon–Fri 09:00–12:00 and 14:00–18:00 are peak, weekends and statutory holidays are all off-peak.',
      'config.decimals': 'Amount decimals',
      'config.decimals.hint': 'Integer 0–8, default 2 (cents). Display only.',
      'config.pricing': 'Model prices',
      'config.pricing.hint': 'Keys are model-name substrings (case-insensitive); a match overrides the built-in price. Unit: CNY per 1M tokens.',
      'config.pricing.builtin': 'Built-in prices (deepseek-flash, deepseek-v4-flash, deepseek-v4-flash-vision-exp, deepseek-v4-pro) are in the README; list overrides here only.',
      'config.pricing.model': 'Model name (substring)',
      'config.pricing.hit': 'Input · cache hit',
      'config.pricing.miss': 'Input · miss',
      'config.pricing.out': 'Output',
      'config.pricing.offPeak': 'Off-peak',
      'config.pricing.peak': 'Peak',
      'config.pricing.add': 'Add model',
      'config.pricing.remove': 'Remove',
      'config.pricing.unpriced': 'Not priced',
      'config.pricing.unpricedHint': 'When checked, usage of matching models shows "Not priced" and applies no price.',
      'config.holidays': 'Extra holidays',
      'config.holidays.hint': 'These dates (Beijing time) are priced as off-peak all day, for dates outside the built-in holiday table.',
      'config.holidays.add': 'Add date',
      'config.holidays.empty': 'No extra holidays.',
      'config.holidays.remove': 'Remove',
      'config.save': 'Save',
      'config.saving': 'Saving…',
      'config.revert': 'Revert',
      'config.saved': 'Saved; restart DSH to apply.',
      'config.saveFailed': 'Save refused: validation failed, or the settings changed elsewhere. Revert and retry.',
      'config.unsaved': 'Unsaved changes',
      'config.errors.modelEmpty': 'Row {index}: model name must not be empty.',
      'config.errors.modelDuplicate': 'Row {index}: duplicate of row {other}.',
      'config.errors.priceInvalid': 'Row {index}: prices must be numbers ≥ 0.',
      'config.errors.decimals': 'Decimals must be an integer 0–8.',
      'config.errors.dateInvalid': 'Date must be YYYY-MM-DD.',
    }

    const STYLE = `
      .duc-anchor {
        display: inline-flex;
        min-width: 0;
        font-size: calc(var(--dsh-content-font-size-secondary, 13px) - 1px);
        line-height: calc(20px + var(--dsh-content-font-delta-secondary, 0px));
      }
      .duc-pill {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        box-sizing: border-box;
        max-width: 100%;
        padding: 1px 8px;
        border: none;
        border-radius: var(--dsw-radius-sm, 6px);
        background: transparent;
        color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary));
        font: inherit;
        line-height: inherit;
        white-space: nowrap;
        font-variant-numeric: tabular-nums;
        text-align: left;
        cursor: pointer;
        appearance: none;
      }
      button.duc-pill:hover,
      button.duc-pill[aria-expanded='true'] {
        background: var(--dsw-alias-interactive-bg-hover, var(--dsw-alias-bg-layer-2));
        color: var(--dsw-alias-label-secondary);
      }
      .duc-pill:focus-visible {
        outline: 2px solid var(--dsw-alias-brand-primary);
        outline-offset: 2px;
      }
      .duc-pill svg {
        width: 14px;
        height: 14px;
        flex: none;
        color: var(--dsw-alias-brand-primary);
      }
      .duc-pill-label {
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .duc-pill-amount {
        color: var(--dsw-alias-label-primary);
        font-weight: 500;
      }
      .duc-pill.duc-cost-pill,
      .duc-pill.duc-turn-pill {
        height: calc(28px + var(--dsh-content-font-delta, 0px));
        padding: 0 8px;
      }
      /* DSH renders its "用量 … tok" trigger and the clock together inside
         one end-info span, so no slot can sit between them. Flatten that
         span only on rows containing our per-turn cost entry, then use flex
         order to place the entry right after 用量 and before the clock:
         copy / feedback / branch / 用量 / 本轮费用 / time. */
      .duc-turn-anchor {
        order: 2;
      }
      [data-clock='end']:has(.duc-turn-anchor) > span:last-child {
        display: contents;
      }
      [data-clock='end']:has(.duc-turn-anchor) > span:last-child > span:last-child {
        order: 3;
      }

      .duc-dialog {
        position: fixed;
        /* Stay above the built-in stats dialog layer (1100) and ambient
           floating widgets commonly mounted at z-index 9999. */
        z-index: 12000;
        box-sizing: border-box;
        width: min(392px, calc(100vw - 24px));
        max-height: calc(100vh - 24px);
        max-height: calc(100dvh - 24px);
        overflow-x: hidden;
        overflow-y: auto;
        padding: 16px;
        border: 1px solid var(--dsw-alias-border-l1);
        border-radius: 16px;
        background: var(--dsw-specific-menu, var(--dsw-alias-bg-overlay));
        color: var(--dsw-alias-label-secondary);
        box-shadow: var(--dsw-elevation-prominent, none);
        backdrop-filter: var(--dsw-menu-backdrop-filter, none);
        font: inherit;
        font-size: 12px;
        line-height: 18px;
        text-align: left;
        font-variant-numeric: tabular-nums;
        overflow-wrap: anywhere;
      }
      .duc-dialog:focus {
        outline: none;
      }
      .duc-dialog * {
        box-sizing: border-box;
      }
      .duc-dialog-head {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: 16px;
      }
      .duc-title {
        display: inline-flex;
        align-items: center;
        gap: 7px;
        min-width: 0;
        color: var(--dsw-alias-label-primary);
        font-size: 13px;
        font-weight: 500;
        line-height: 22px;
      }
      .duc-title svg {
        width: 16px;
        height: 16px;
        flex: none;
        color: var(--dsw-alias-brand-primary);
      }
      .duc-value {
        color: var(--dsw-alias-label-primary);
        font-size: 15px;
        font-weight: 600;
        line-height: 22px;
        text-align: right;
        white-space: nowrap;
      }
      .duc-subline {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 4px 8px;
        margin-top: 5px;
      }
      .duc-hr {
        margin: 12px 0;
        border: 0;
        border-top: 1px solid var(--dsw-alias-border-l1);
      }
      .duc-badge {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        height: 20px;
        padding: 0 7px;
        border: 1px solid var(--dsw-alias-border-l2);
        border-radius: 999px;
        background: var(--dsw-alias-bg-layer-2);
        color: var(--dsw-alias-label-primary);
        font-size: 11px;
        line-height: 18px;
        font-weight: 500;
        white-space: nowrap;
      }
      .duc-section-head {
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        gap: 12px;
        margin: 0 0 6px;
        color: var(--dsw-alias-label-primary);
        font-weight: 500;
      }
      .duc-section-meta {
        color: var(--dsw-alias-label-primary);
        font-size: 12px;
        font-weight: 400;
        line-height: 18px;
        white-space: nowrap;
      }
      .duc-kv {
        display: grid;
        grid-template-columns: minmax(0, 1fr) auto;
        gap: 5px 16px;
        margin: 0;
      }
      .duc-kv dt {
        min-width: 0;
        margin: 0;
        color: var(--dsw-alias-label-secondary);
      }
      .duc-kv dd {
        min-width: 0;
        margin: 0;
        color: var(--dsw-alias-label-primary);
        text-align: right;
        white-space: nowrap;
      }
      .duc-segment {
        padding: 0;
      }
      .duc-segment + .duc-segment {
        margin-top: 12px;
        padding-top: 12px;
        border-top: 1px solid var(--dsw-alias-border-l1);
      }
      .duc-segment-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        margin-bottom: 4px;
      }
      .duc-segment-id {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 4px 6px;
        min-width: 0;
      }
      .duc-segment-model {
        min-width: 0;
        color: var(--dsw-alias-label-primary);
        font-weight: 500;
        overflow-wrap: anywhere;
      }
      .duc-segment-total {
        flex: none;
        color: var(--dsw-alias-label-primary);
        font-weight: 500;
        white-space: nowrap;
      }
      .duc-charge {
        padding: 7px 0 0;
      }
      .duc-charge + .duc-charge {
        margin-top: 7px;
        border-top: 1px dashed var(--dsw-alias-border-l1);
      }
      .duc-charge-title {
        margin-bottom: 2px;
        color: var(--dsw-alias-label-primary);
        font-weight: 500;
      }
      .duc-charge-grid {
        display: grid;
        grid-template-columns: auto minmax(0, 1fr);
        gap: 1px 12px;
        margin: 0;
      }
      .duc-charge-grid dt {
        min-width: 0;
        margin: 0;
        color: var(--dsw-alias-label-secondary);
      }
      .duc-charge-grid dd {
        min-width: 0;
        margin: 0;
        color: var(--dsw-alias-label-primary);
        text-align: right;
        overflow-wrap: anywhere;
      }
      .duc-charge-grid .duc-charge-amount {
        color: var(--dsw-alias-label-primary);
        font-weight: 500;
      }
      .duc-warning {
        margin-top: 10px;
        padding: 7px 9px;
        border: 1px solid var(--dsw-alias-border-l2);
        border-left: 3px solid var(--dsw-alias-state-warn-primary);
        border-radius: 8px;
        background: var(--dsw-alias-bg-layer-2);
        color: var(--dsw-alias-label-primary);
        font-size: 12px;
        line-height: 18px;
      }
      .duc-context {
        margin-top: 11px;
        padding-top: 10px;
        border-top: 1px solid var(--dsw-alias-border-l1);
        color: var(--dsw-alias-label-secondary);
        font-size: 11px;
        line-height: 16px;
      }
      .duc-config {
        display: flex;
        flex-direction: column;
        gap: 14px;
        max-width: 760px;
        font-size: 13px;
        color: var(--dsw-alias-label-primary);
      }
      .duc-config-head { display: flex; flex-direction: column; gap: 2px; }
      .duc-config-title { margin: 0; font-size: 14px; font-weight: 600; color: var(--dsw-alias-label-primary); }
      .duc-config-intro { margin: 0; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); }
      .duc-config-disclosure { margin: 0; }
      .duc-config-disclosure > summary {
        display: flex;
        align-items: center;
        gap: 8px;
        box-sizing: border-box;
        width: 100%;
        padding: 9px 14px;
        border: 1px solid var(--dsw-alias-border-l3);
        border-radius: var(--dsw-radius-md, 8px);
        background: var(--dsw-alias-bg-layer-1, transparent);
        color: var(--dsw-alias-label-primary);
        font-size: 13px;
        font-weight: 500;
        line-height: 20px;
        cursor: pointer;
        user-select: none;
        list-style: none;
      }
      .duc-config-disclosure-label { flex: 1; text-align: left; }
      .duc-config-disclosure > summary::-webkit-details-marker { display: none; }
      .duc-config-disclosure > summary:hover { background: var(--dsw-alias-interactive-bg-hover, var(--dsw-alias-bg-layer-2, transparent)); }
      .duc-config-disclosure > summary:focus-visible {
        outline: 2px solid var(--dsw-focus-ring-color, var(--dsw-alias-brand-primary));
        outline-offset: 1px;
      }
      .duc-disclosure-chevron { transition: transform 0.15s ease; flex: none; }
      .duc-config-disclosure[open] > summary .duc-disclosure-chevron { transform: rotate(90deg); }
      /* Enclose the expanded settings in a card with the same border language
         as the entry button, so the fields read as belonging to this entry. */
      .duc-config-disclosure > .duc-config {
        margin-top: 8px;
        padding: 14px 16px 16px;
        border: 1px solid var(--dsw-alias-border-l3);
        border-radius: var(--dsw-radius-md, 8px);
        background: var(--dsw-alias-bg-layer-1, transparent);
      }
      .duc-config-status { margin: 0; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); }
      .duc-config-group {
        display: flex;
        flex-direction: column;
        gap: 8px;
        padding-top: 12px;
        border-top: 1px solid var(--dsw-alias-border-l1);
      }
      .duc-config-group-title { font-size: 13px; font-weight: 600; color: var(--dsw-alias-label-primary); }
      .duc-config-hint { margin: 0; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-tertiary); }
      .duc-config-field-label { font-size: 13px; font-weight: 500; color: var(--dsw-alias-label-primary); }
      .duc-config-radios { display: flex; flex-direction: column; gap: 6px; }
      .duc-config-radio { display: flex; align-items: flex-start; gap: 8px; cursor: pointer; }
      .duc-config-radio input { margin-top: 3px; accent-color: var(--dsw-alias-brand-primary); }
      .duc-config-radio-label { display: block; font-size: 13px; color: var(--dsw-alias-label-primary); }
      .duc-config-radio-hint { display: block; font-size: 12px; line-height: 17px; color: var(--dsw-alias-label-tertiary); }
      .duc-config-decimals { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
      .duc-config input[type='number'],
      .duc-config input[type='text'],
      .duc-config input[type='date'] {
        box-sizing: border-box;
        height: 28px;
        padding: 0 8px;
        border: 1px solid var(--dsw-alias-border-l2);
        border-radius: var(--dsw-radius-sm, 6px);
        background: var(--dsw-alias-bg-layer-1, transparent);
        color: var(--dsw-alias-label-primary);
        font: inherit;
      }
      .duc-config input:focus-visible {
        outline: 2px solid var(--dsw-focus-ring-color, var(--dsw-alias-brand-primary));
        outline-offset: 1px;
      }
      .duc-config input:disabled { opacity: 0.55; }
      .duc-config-decimals input[type='number'] { width: 72px; }
      .duc-config-price-row {
        display: flex;
        align-items: flex-start;
        gap: 10px;
        flex-wrap: wrap;
        padding: 10px;
        border: 1px solid var(--dsw-alias-border-l1);
        border-radius: var(--dsw-radius-md, 8px);
      }
      .duc-config-price-model { display: flex; flex-direction: column; gap: 6px; min-width: 180px; flex: 1 1 180px; }
      .duc-config-price-model-input { width: 100%; }
      .duc-config-price-unpriced {
        display: flex;
        align-items: center;
        gap: 6px;
        font-size: 12px;
        color: var(--dsw-alias-label-secondary);
        cursor: pointer;
      }
      .duc-config-price-unpriced input { accent-color: var(--dsw-alias-brand-primary); }
      .duc-config-price-groups { display: flex; gap: 12px; flex-wrap: wrap; }
      .duc-config-price-group { display: flex; flex-direction: column; gap: 4px; }
      .duc-config-price-group-label { font-size: 12px; color: var(--dsw-alias-label-secondary); }
      .duc-config-price-box { display: flex; align-items: center; gap: 6px; }
      .duc-config-price-box-label { width: 32px; font-size: 12px; color: var(--dsw-alias-label-tertiary); }
      .duc-config-price-box input { width: 76px; }
      .duc-config-row-remove {
        align-self: center;
        width: 26px;
        height: 26px;
        border: 1px solid var(--dsw-alias-border-l2);
        border-radius: var(--dsw-radius-sm, 6px);
        background: transparent;
        color: var(--dsw-alias-label-secondary);
        font: inherit;
        line-height: 1;
        cursor: pointer;
      }
      .duc-config-row-remove:hover:not(:disabled) {
        background: var(--dsw-alias-interactive-bg-hover);
        color: var(--dsw-alias-label-primary);
      }
      .duc-config-add {
        align-self: flex-start;
        padding: 4px 10px;
        border: 1px dashed var(--dsw-alias-border-l2);
        border-radius: var(--dsw-radius-sm, 6px);
        background: transparent;
        color: var(--dsw-alias-label-secondary);
        font: inherit;
        font-size: 12px;
        cursor: pointer;
      }
      .duc-config-add:hover:not(:disabled) {
        background: var(--dsw-alias-interactive-bg-hover);
        color: var(--dsw-alias-label-primary);
      }
      .duc-config-chips { display: flex; flex-wrap: wrap; gap: 6px; }
      .duc-config-chip {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 2px 8px;
        border: 1px solid var(--dsw-alias-border-l2);
        border-radius: var(--dsw-radius-sm, 6px);
        background: var(--dsw-alias-bg-layer-2, transparent);
        font-size: 12px;
        color: var(--dsw-alias-label-primary);
      }
      .duc-config-chip button {
        border: none;
        background: transparent;
        color: var(--dsw-alias-label-tertiary);
        font: inherit;
        cursor: pointer;
        padding: 0 2px;
      }
      .duc-config-holiday-add { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
      .duc-config-foot {
        display: flex;
        align-items: center;
        gap: 12px;
        flex-wrap: wrap;
        padding-top: 12px;
        border-top: 1px solid var(--dsw-alias-border-l1);
      }
      .duc-config-errors {
        margin: 0;
        padding: 0 0 0 18px;
        font-size: 12px;
        line-height: 18px;
        color: var(--dsw-alias-state-error-primary, var(--dsw-alias-label-error));
      }
      .duc-config-unsaved { font-size: 12px; color: var(--dsw-alias-label-tertiary); }
      .duc-config-saved { font-size: 12px; color: var(--dsw-alias-state-done-primary, var(--dsw-alias-state-success-primary)); }
      .duc-config-failed { font-size: 12px; color: var(--dsw-alias-state-error-primary, var(--dsw-alias-label-error)); }
      .duc-config-actions { display: flex; gap: 8px; margin-left: auto; }
      .duc-config-btn {
        padding: 5px 14px;
        border: 1px solid var(--dsw-alias-border-l2);
        border-radius: var(--dsw-radius-sm, 6px);
        background: transparent;
        color: var(--dsw-alias-label-primary);
        font: inherit;
        font-size: 13px;
        cursor: pointer;
      }
      .duc-config-btn:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); }
      .duc-config-btn:disabled { opacity: 0.55; cursor: default; }
      .duc-config-btn-primary {
        border-color: var(--dsw-alias-button-primary-fill, var(--dsw-alias-brand-primary));
        background: var(--dsw-alias-button-primary-fill, var(--dsw-alias-brand-primary));
        color: var(--dsw-alias-label-on-color);
      }
      .duc-config-btn-primary:hover:not(:disabled) {
        background: var(--dsw-alias-button-primary-hover, var(--dsw-alias-brand-primary));
      }
    `

    // ---------------------------------------------------------------------
    // Formatting
    // ---------------------------------------------------------------------

    function formatExact(value) {
      const digits = String(Math.max(0, Math.trunc(Number(value) || 0)))
      return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
    }

    function formatCompact(value) {
      if (value < 1_000) return String(Math.round(value))
      const scaled = (candidate) => candidate >= 100
        ? String(Math.round(candidate))
        : String(Math.round(candidate * 10) / 10)
      if (value < 1_000_000) return `${scaled(value / 1_000)}K`
      return `${scaled(value / 1_000_000)}M`
    }

    function formatPercent(cacheRead, promptTokens, decimals) {
      if (promptTokens <= 0) return null
      if (cacheRead >= promptTokens) return '100'
      const ratio = (cacheRead / promptTokens) * 100
      const scale = 10 ** decimals
      const rounded = Math.round(ratio * scale) / scale
      if (rounded < 100) return rounded.toFixed(decimals).replace(/\.0+$/, '')
      const floored = Math.floor(ratio * scale) / scale
      return floored.toFixed(decimals).replace(/0+$/, '').replace(/\.$/, '')
    }

    function formatRate(value) {
      return String(Number(Number(value).toFixed(6)))
    }

    // Amount precision is a display preference. The Host validates the config
    // and puts it into the view; these fallbacks keep an older view usable.
    const DEFAULT_AMOUNT_DECIMALS = 2
    const MAX_AMOUNT_DECIMALS = 8

    function normalizeAmountDecimals(value) {
      return Number.isInteger(value) && value >= 0 && value <= MAX_AMOUNT_DECIMALS
        ? value
        : DEFAULT_AMOUNT_DECIMALS
    }

    function roundToDecimals(value, decimals) {
      const factor = 10 ** decimals
      return Math.round((value + Number.EPSILON) * factor) / factor
    }

    function formatFixedMoney(value, decimals) {
      return roundToDecimals(value, decimals).toFixed(decimals)
    }

    function smallestUnit(decimals) {
      return formatFixedMoney(10 ** -decimals, decimals)
    }

    function roundsToZero(value, decimals) {
      return value > 0 && roundToDecimals(value, decimals) === 0
    }

    /** Decimal places needed to show a positive sub-cent amount truthfully. */
    function significantDecimals(value) {
      let digits = 0
      let scaled = value
      while (digits < MAX_AMOUNT_DECIMALS && scaled < 1) {
        scaled *= 10
        digits += 1
      }
      return digits
    }

    function yuanAmount(value, t, decimals) {
      if (roundsToZero(value, decimals)) {
        return t('money.yuanLess', { value: smallestUnit(decimals) })
      }
      return t('money.yuan', { value: formatFixedMoney(value, decimals) })
    }

    function compactAmount(value, t, decimals) {
      if (roundsToZero(value, decimals)) {
        return t('money.compactLess', { value: smallestUnit(decimals) })
      }
      return t('money.compact', { value: formatFixedMoney(value, decimals) })
    }

    function roundAmount(value) {
      return Math.round((value + Number.EPSILON) * 1e10) / 1e10
    }

    function promptTokens(tokens) {
      return tokens.uncachedInput + tokens.cacheRead + tokens.cacheWrite
    }

    function contextPercent(used, windowSize) {
      if (!(used >= 0) || !(windowSize > 0)) return null
      return Math.max(0, Math.min(100, Math.round((used / windowSize) * 100)))
    }

    function amountStatus(aggregate, t, compact, decimals) {
      const places = normalizeAmountDecimals(decimals)
      const hasPriced = aggregate.attemptCount > aggregate.unpricedAttempts
      if (aggregate.complete) {
        return compact
          ? compactAmount(aggregate.costCny, t, places)
          : yuanAmount(aggregate.costCny, t, places)
      }
      if (hasPriced) {
        // A partly unpriced total is a lower bound. If the priced part would
        // round to zero, keep enough digits to distinguish it from a free call.
        const digits = roundsToZero(aggregate.costCny, places)
          ? Math.min(MAX_AMOUNT_DECIMALS, Math.max(places, significantDecimals(aggregate.costCny)))
          : places
        return t(compact ? 'money.compactAtLeast' : 'money.yuanAtLeast', {
          value: formatFixedMoney(aggregate.costCny, digits),
        })
      }
      return t('amount.unpriced')
    }

    function routeLabel(segment, t) {
      const model = segment.model || t('model.unknown')
      return segment.provider ? `${segment.provider}/${model}` : model
    }

    // ---------------------------------------------------------------------
    // Small UI pieces
    // ---------------------------------------------------------------------

    function CostIcon({ size = 14 }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': true, focusable: 'false',
      },
      h('circle', { cx: 12, cy: 12, r: 8.5 }),
      h('path', { d: 'M8.7 7.8 12 11.7l3.3-3.9' }),
      h('path', { d: 'M12 11.7v6.3' }),
      h('path', { d: 'M8.8 12.7h6.4' }),
      h('path', { d: 'M8.8 15.2h6.4' }))
    }

    function DisclosureChevron({ size = 12 }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round',
        className: 'duc-disclosure-chevron',
        'aria-hidden': true, focusable: 'false',
      }, h('path', { d: 'm9 6 6 6-6 6' }))
    }

    function PeriodBadge({ period, label }) {
      return h('span', { className: 'duc-badge', 'data-period': period }, label)
    }

    function TokenSummary({ tokens, t, decimals }) {
      const hit = formatPercent(tokens.cacheRead, promptTokens(tokens), decimals)
      const rows = []
      const add = (key, label, value) => {
        rows.push(h('dt', { key: `${key}-label` }, t(label)))
        rows.push(h('dd', { key: `${key}-value` }, value))
      }
      if (hit !== null) add('hit', 'tokens.cacheHit', `${hit}%`)
      add('uncachedInput', 'tokens.uncachedInput', `${formatExact(tokens.uncachedInput)} tok`)
      add('cacheRead', 'tokens.cacheRead', `${formatExact(tokens.cacheRead)} tok`)
      if (tokens.cacheWrite > 0) add('cacheWrite', 'tokens.cacheWrite', `${formatExact(tokens.cacheWrite)} tok`)
      add('output', 'tokens.output', `${formatExact(tokens.output)} tok`)
      return h('section', { 'data-duc-section': 'tokens' },
        h('div', { className: 'duc-section-head' },
          t('tokens.title'),
          h('span', { className: 'duc-section-meta' }, `${formatExact(tokens.total)} tok`)),
        h('dl', { className: 'duc-kv' }, ...rows))
    }

    function ChargeBlock({ title, tokens, rate, amount, decimals, t }) {
      return h('div', { className: 'duc-charge' },
        h('div', { className: 'duc-charge-title' }, title),
        h('dl', { className: 'duc-charge-grid' },
          h('dt', null, t('cost.unitPrice')),
          h('dd', null, rate === null ? '—' : t('price.unit', { price: formatRate(rate) })),
          h('dt', null, t('cost.usage')),
          h('dd', null, `${formatExact(tokens)} tokens`),
          h('dt', null, t('cost.amount')),
          h('dd', { className: 'duc-charge-amount' },
            amount === null ? t('amount.unpriced') : yuanAmount(amount, t, decimals))))
    }

    function SegmentBlock({ segment, decimals, t }) {
      const rates = segment.priced ? segment.unitPrices : null
      const hitAmount = rates === null ? null
        : roundAmount((segment.tokens.cacheRead / 1_000_000) * rates.hit)
      const missAmount = rates === null ? null
        : roundAmount(((segment.tokens.uncachedInput + segment.tokens.cacheWrite) / 1_000_000) * rates.miss)
      const outputAmount = rates === null ? null
        : roundAmount((segment.tokens.output / 1_000_000) * rates.out)
      return h('section', {
        className: 'duc-segment',
        'data-duc-period': segment.period,
        'data-duc-model': segment.model,
      },
      h('div', { className: 'duc-segment-head' },
        h('span', { className: 'duc-segment-id' },
          h(PeriodBadge, {
            period: segment.period,
            label: t(segment.period === 'peak' ? 'period.peak' : 'period.offPeak'),
          }),
          h('span', { className: 'duc-segment-model' }, routeLabel(segment, t))),
        h('span', { className: 'duc-segment-total' },
          segment.priced ? yuanAmount(segment.costCny, t, decimals) : t('amount.unpriced'))),
      h(ChargeBlock, {
        title: t('cost.inputHit'), tokens: segment.tokens.cacheRead,
        rate: rates === null ? null : rates.hit, amount: hitAmount, decimals, t,
      }),
      h(ChargeBlock, {
        title: t('cost.inputMiss'), tokens: segment.tokens.uncachedInput + segment.tokens.cacheWrite,
        rate: rates === null ? null : rates.miss, amount: missAmount, decimals, t,
      }),
      h(ChargeBlock, {
        title: t('cost.output'), tokens: segment.tokens.output,
        rate: rates === null ? null : rates.out, amount: outputAmount, decimals, t,
      }))
    }

    // ---------------------------------------------------------------------
    // Dialog mechanics
    // ---------------------------------------------------------------------

    function useCostDialog() {
      const [open, setOpen] = useState(false)
      const rootRef = useRef(null)
      const panelRef = useRef(null)
      const triggerRef = useRef(null)
      useEffect(() => {
        if (!open) return undefined
        const inside = (target) => {
          return target instanceof Node
            && ((rootRef.current && rootRef.current.contains(target))
              || (panelRef.current && panelRef.current.contains(target)))
        }
        const onPointerDown = (event) => {
          if (!inside(event.target)) setOpen(false)
        }
        const onClick = (event) => {
          if (!inside(event.target)) setOpen(false)
        }
        const onKeyDown = (event) => {
          if (event.key !== 'Escape') return
          const active = document.activeElement
          setOpen(false)
          if (triggerRef.current
            && ((panelRef.current && panelRef.current.contains(active))
              || (rootRef.current && rootRef.current.contains(active)))) {
            triggerRef.current.focus({ preventScroll: true })
          }
        }
        document.addEventListener('pointerdown', onPointerDown, true)
        document.addEventListener('click', onClick, true)
        document.addEventListener('keydown', onKeyDown)
        return () => {
          document.removeEventListener('pointerdown', onPointerDown, true)
          document.removeEventListener('click', onClick, true)
          document.removeEventListener('keydown', onKeyDown)
        }
      }, [open])
      return { open, setOpen, rootRef, panelRef, triggerRef }
    }

    function useAnchoredPosition(rootRef, panelRef) {
      const [position, setPosition] = useState(null)
      useLayoutEffect(() => {
        let frame = 0
        const update = () => {
          const anchor = rootRef.current
          const panel = panelRef.current
          if (!anchor || !panel) return
          const a = anchor.getBoundingClientRect()
          const p = panel.getBoundingClientRect()
          const vw = window.innerWidth
          const vh = window.innerHeight
          const margin = 12
          const gap = 8
          const maxLeft = Math.max(margin, vw - margin - p.width)
          const left = Math.min(Math.max(margin, a.left), maxLeft)
          let top = a.top - gap - p.height
          if (top < margin) {
            top = Math.min(Math.max(margin, a.bottom + gap), Math.max(margin, vh - margin - p.height))
          }
          setPosition((previous) => {
            if (previous && previous.left === left && previous.top === top) return previous
            return { left, top }
          })
        }
        const schedule = () => {
          if (frame !== 0) return
          frame = window.requestAnimationFrame(() => {
            frame = 0
            update()
          })
        }
        update()
        window.addEventListener('resize', schedule)
        window.addEventListener('scroll', schedule, true)
        let observer
        if (typeof ResizeObserver !== 'undefined' && panelRef.current) {
          observer = new ResizeObserver(schedule)
          observer.observe(panelRef.current)
        }
        return () => {
          if (frame !== 0) window.cancelAnimationFrame(frame)
          window.removeEventListener('resize', schedule)
          window.removeEventListener('scroll', schedule, true)
          if (observer) observer.disconnect()
        }
        // Mounted once per opening; refs are stable for the mounted panel.
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [])
      return position
    }

    function amountWarning(target, t) {
      return target.complete
        ? null
        : h('div', { className: 'duc-warning', role: 'note' },
          t('warning.unpriced', { tokens: formatExact(target.unpricedTokens) }))
    }

    function contextLine(target, t, isTurn) {
      const context = contextPercent(target.contextUsedTokens, target.contextWindow)
      return context === null
        ? null
        : h('div', { className: 'duc-context' },
          t(isTurn ? 'dialog.turnContextUsed' : 'dialog.contextUsed', { percent: context }))
    }

    /**
     * Cumulative and per-turn costs share one single-column dialog style:
     * title + amount, request statistics, the scope's token usage, per-model
     * charge blocks, warning and context. Pricing notes live in the README.
     */
    function DialogPanel({ kind, view, target, t, rootRef, panelRef }) {
      const position = useAnchoredPosition(rootRef, panelRef)
      const isTurn = kind === 'turn'
      const amountDecimals = normalizeAmountDecimals(view.amountDecimals)
      useEffect(() => {
        if (panelRef.current) panelRef.current.focus({ preventScroll: true })
      }, [panelRef])
      const title = t(isTurn ? 'dialog.turn.title' : 'dialog.total.title')
      const stats = isTurn
        ? t('dialog.turn.stats', { attempts: target.attemptCount })
        : t('dialog.total.stats', { turns: view.turns.length, attempts: target.attemptCount })
      const children = [
        h('div', { className: 'duc-dialog-head', key: 'head' },
          h('div', { className: 'duc-title' }, h(CostIcon, { size: 16 }), h('span', null, title)),
          h('div', { className: 'duc-value', 'data-duc-amount': '' }, amountStatus(target, t, false, amountDecimals))),
        h('div', { className: 'duc-subline', key: 'subline' },
          h('span', null, stats)),
        h('hr', { className: 'duc-hr', key: 'hr-1' }),
        h(TokenSummary, { key: 'tokens', tokens: target.tokens, t, decimals: 1 }),
        h('hr', { className: 'duc-hr', key: 'hr-2' }),
        h('div', { className: 'duc-section-head', key: 'cost-head' },
          h('span', null, t('cost.title'))),
        ...target.segments.map((segment, index) => h(SegmentBlock, {
          key: `${segment.period}-${segment.provider}-${segment.model}-${index}`,
          segment, decimals: amountDecimals, t,
        })),
      ]
      const warning = amountWarning(target, t)
      if (warning !== null) children.push(h(Fragment, { key: 'warning-wrap' }, warning))
      const context = contextLine(target, t, isTurn)
      if (context !== null) children.push(h(Fragment, { key: 'context-wrap' }, context))

      const style = {
        left: position ? position.left : 12,
        top: position ? position.top : 12,
        visibility: position ? 'visible' : 'hidden',
      }
      return ReactDOM.createPortal(
        h('div', {
          ref: panelRef,
          className: 'duc-dialog',
          role: 'dialog',
          'aria-modal': 'false',
          'aria-label': title,
          tabIndex: -1,
          'data-duc-dialog': kind,
          style,
        }, ...children),
        document.body,
      )
    }

    // ---------------------------------------------------------------------
    // Slot components
    // ---------------------------------------------------------------------

    /**
     * Separate cumulative-cost entry in the composer dock (next to DSH's
     * native Token 用量 pill). It no longer replaces the built-in usage
     * control; same pill style and dialog style as the per-turn cost entry.
     */
    function CumulativeCostPillInner({ view, t }) {
      const dialog = useCostDialog()
      const totals = view.totals
      const amountDecimals = normalizeAmountDecimals(view.amountDecimals)
      const amountText = amountStatus(totals, t, true, amountDecimals)
      const aria = `${t('total.trigger')}: ${amountStatus(totals, t, false, amountDecimals)}`
        + ` · ${t('dialog.total.stats', { turns: view.turns.length, attempts: totals.attemptCount })}`
      const toggle = () => dialog.setOpen(!dialog.open)
      return h(Fragment, null,
        h('span', {
          className: 'duc-anchor', ref: dialog.rootRef, 'data-usage-cost': 'total',
        },
        h('button', {
          ref: dialog.triggerRef,
          type: 'button',
          className: 'duc-pill duc-cost-pill',
          'aria-haspopup': 'dialog',
          'aria-expanded': dialog.open,
          'aria-label': aria,
          title: aria,
          onClick: toggle,
        },
        h(CostIcon),
        h('span', { className: 'duc-pill-label' }, t('total.trigger')),
        h('span', { className: 'duc-pill-amount', 'data-duc-total-amount': '' }, amountText))),
        dialog.open && h(DialogPanel, {
          kind: 'total', view, target: totals, t,
          rootRef: dialog.rootRef, panelRef: dialog.panelRef,
        }))
    }

    function CumulativeCostPill({ useProjection, usePerformanceUsage, t }) {
      const mode = typeof usePerformanceUsage === 'function'
        ? usePerformanceUsage(value => value)
        : 'detailed'
      const view = useProjection ? useProjection('usageCost') : undefined
      if (mode === 'compact') return null
      if (!view || !view.totals || view.totals.attemptCount === 0 || view.totals.tokens.total === 0) return null
      return h(CumulativeCostPillInner, { view, t })
    }

    /**
     * Per-turn cost pill. DSH's built-in "用量" trigger lives in the private
     * TurnTailNodeView and its dialog exposes no extension slot, so this entry
     * joins the same finalized-assistant action row through the official
     * `conversation.chat.assistant-actions` list. Styles in STYLE reorder the
     * row so the pill sits immediately right of 用量 and left of the clock.
     */
    function TurnCostAction(props) {
      const { messageId, useChat, useProjection, usePerformanceUsage, t } = props
      const mode = typeof usePerformanceUsage === 'function'
        ? usePerformanceUsage(value => value)
        : 'detailed'
      const turnNumber = useChat((snapshot) => {
        for (const node of snapshot.nodes.values()) {
          if (node.kind === 'assistant-step' && node.data.finalNode?.messageId === messageId) {
            return node.data.turn
          }
        }
        return undefined
      })
      const view = typeof useProjection === 'function' ? useProjection('usageCost') : undefined
      if (mode === 'compact' || turnNumber === undefined || !view || !Array.isArray(view.turns)) return null
      const turnView = view.turns.find(candidate => candidate.turn === turnNumber)
      if (!turnView) return null
      return h(TurnCostPillInner, { view, turnView, t })
    }

    function TurnCostPillInner({ view, turnView, t }) {
      const dialog = useCostDialog()
      const amountDecimals = normalizeAmountDecimals(view.amountDecimals)
      const amountText = amountStatus(turnView, t, true, amountDecimals)
      const aria = `${t('dialog.turn.title')}: ${amountStatus(turnView, t, false, amountDecimals)}`
        + ` · ${formatCompact(turnView.tokens.total)} tok`
        + ` · ${t('dialog.turn.stats', { attempts: turnView.attemptCount })}`
      const toggle = () => dialog.setOpen(!dialog.open)
      return h(Fragment, null,
        h('span', {
          className: 'duc-anchor duc-turn-anchor', ref: dialog.rootRef,
          'data-usage-cost-turn': turnView.turn,
        },
        h('button', {
          ref: dialog.triggerRef,
          type: 'button',
          className: 'duc-pill duc-turn-pill',
          'aria-haspopup': 'dialog',
          'aria-expanded': dialog.open,
          'aria-label': aria,
          title: aria,
          onClick: toggle,
        },
        h(CostIcon),
        h('span', { className: 'duc-pill-label' }, t('turn.trigger')),
        h('span', { className: 'duc-pill-amount', 'data-duc-turn-amount': '' }, amountText))),
        dialog.open && h(DialogPanel, {
          kind: 'turn', view, target: turnView, t,
          rootRef: dialog.rootRef, panelRef: dialog.panelRef,
        }))
    }

    // ---------------------------------------------------------------------
    // Plugin manager configuration page
    // ---------------------------------------------------------------------

    /** The `plugins.row.config` key the plugin manager resolves for this row. */
    const CONFIG_KEY = '@skpc9/dsh-usage-cost#dsh-usage-cost'

    /** The Host settings namespace for this plugin (its Host entry id). */
    const CONFIG_NS = 'dsh-usage-cost'

    /** Matches YYYY-MM-DD calendar dates without relying on Date parsing. */
    const DATE_PATTERN = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/

    /** Monotonic ids so React list keys survive model renames and duplicates. */
    let configRowSeq = 0

    /**
     * Parse one price input box. Empty means "missing" (null); a non-numeric
     * entry becomes NaN so validation can report it.
     */
    function parsePriceInput(text) {
      const trimmed = String(text ?? '').trim()
      if (trimmed === '') return null
      const value = Number(trimmed)
      return Number.isFinite(value) ? value : NaN
    }

    /** One draft price row -> the Host config entry (`null` for 不计价). */
    function priceRowToEntry(row) {
      if (row.unpriced) return null
      return {
        hit: [row.hitOff, row.hitPeak],
        miss: [row.missOff, row.missPeak],
        out: [row.outOff, row.outPeak],
      }
    }

    /** One Host config entry -> one editable draft price row (inputs as strings). */
    function entryToPriceRow(model, entry) {
      const isNull = entry === null || entry === undefined
      const source = isNull || typeof entry !== 'object' ? {} : entry
      const num = (pair, index) => (Array.isArray(pair) && Number.isFinite(pair[index]) ? String(pair[index]) : '')
      return {
        model,
        unpriced: isNull,
        hitOff: num(source.hit, 0),
        hitPeak: num(source.hit, 1),
        missOff: num(source.miss, 0),
        missPeak: num(source.miss, 1),
        outOff: num(source.out, 0),
        outPeak: num(source.out, 1),
      }
    }

    /** Build the editable draft from one accepted Host snapshot value. */
    function draftFromSnapshotValue(value) {
      const source = value && typeof value === 'object' ? value : {}
      const pricing = source.pricing && typeof source.pricing === 'object' && !Array.isArray(source.pricing)
        ? source.pricing
        : {}
      return {
        timeBasis: source.timeBasis === 'settled' ? 'settled' : 'request',
        amountDecimals: source.amountDecimals === undefined || source.amountDecimals === null
          ? '2'
          : String(source.amountDecimals),
        pricing: Object.entries(pricing).map(([model, entry]) => ({ key: ++configRowSeq, ...entryToPriceRow(model, entry) })),
        holidays: Array.isArray(source.extraHolidays)
          ? source.extraHolidays.filter(item => typeof item === 'string')
          : [],
      }
    }

    /** Mirror of the Host resolveConfig checks; empty result means saveable. */
    function validateDraft(draft, t) {
      const errors = []
      const seen = new Map()
      draft.pricing.forEach((row, index) => {
        const model = row.model.trim()
        if (model === '') {
          errors.push(t('config.errors.modelEmpty', { index: index + 1 }))
        } else {
          const lower = model.toLowerCase()
          if (seen.has(lower)) errors.push(t('config.errors.modelDuplicate', { index: index + 1, other: seen.get(lower) }))
          else seen.set(lower, index + 1)
        }
        if (!row.unpriced) {
          const invalid = ['hitOff', 'hitPeak', 'missOff', 'missPeak', 'outOff', 'outPeak'].some(field => {
            const parsed = parsePriceInput(row[field])
            return parsed === null || Number.isNaN(parsed) || parsed < 0
          })
          if (invalid) errors.push(t('config.errors.priceInvalid', { index: index + 1 }))
        }
      })
      const decimalsText = String(draft.amountDecimals ?? '').trim()
      const decimals = decimalsText === '' ? NaN : Number(decimalsText)
      if (!Number.isInteger(decimals) || decimals < 0 || decimals > 8) errors.push(t('config.errors.decimals'))
      return errors
    }

    /** The atomic mutation set: every field in one write, priced rows as objects or null. */
    function opsFromDraft(draft) {
      const pricing = {}
      for (const row of draft.pricing) pricing[row.model.trim()] = priceRowToEntry(row)
      return [
        { op: 'set', path: ['timeBasis'], value: draft.timeBasis },
        { op: 'set', path: ['amountDecimals'], value: Number(String(draft.amountDecimals).trim()) },
        { op: 'set', path: ['pricing'], value: pricing },
        { op: 'set', path: ['extraHolidays'], value: draft.holidays.slice() },
      ]
    }

    /** One editable price row: model substring, 不计价 toggle, six price boxes, remove. */
    function ConfigPriceRow({ row, disabled, t, onChange, onRemove }) {
      const box = (field, label) => h('label', { className: 'duc-config-price-box', key: field },
        h('span', { className: 'duc-config-price-box-label' }, label),
        h('input', {
          type: 'number',
          min: '0',
          step: 'any',
          value: row[field],
          disabled: disabled || row.unpriced,
          'aria-label': label,
          onChange: event => onChange({ [field]: event.target.value }),
        }))
      const group = (field, label) => h('div', { className: 'duc-config-price-group', key: field },
        h('span', { className: 'duc-config-price-group-label' }, label),
        box(`${field}Off`, t('config.pricing.offPeak')),
        box(`${field}Peak`, t('config.pricing.peak')))
      return h('div', { className: 'duc-config-price-row', 'data-config-row': row.key },
        h('div', { className: 'duc-config-price-model' },
          h('input', {
            type: 'text',
            className: 'duc-config-price-model-input',
            value: row.model,
            disabled,
            placeholder: t('config.pricing.model'),
            'aria-label': t('config.pricing.model'),
            onChange: event => onChange({ model: event.target.value }),
          }),
          h('label', { className: 'duc-config-price-unpriced', title: t('config.pricing.unpricedHint') },
            h('input', {
              type: 'checkbox',
              checked: row.unpriced,
              disabled,
              onChange: event => onChange({ unpriced: event.target.checked }),
            }),
            h('span', null, t('config.pricing.unpriced')))),
        h('div', { className: 'duc-config-price-groups' },
          group('hit', t('config.pricing.hit')),
          group('miss', t('config.pricing.miss')),
          group('out', t('config.pricing.out'))),
        h('button', {
          type: 'button',
          className: 'duc-config-row-remove',
          disabled,
          'aria-label': t('config.pricing.remove'),
          title: t('config.pricing.remove'),
          onClick: onRemove,
        }, '×'))
    }

    /**
     * The plugin manager's configuration page for this plugin's row. It edits
     * the Host's volatile Config namespace through the supplied form and
     * saves every field in one atomic mutation; the projection reprices
     * recorded history on the next view read. Edits stay local until 保存.
     */
    function UsageCostConfigPage({ form, t, embedded = false }) {
      const snapshot = form.state
      const [draft, setDraft] = useState(() => draftFromSnapshotValue(snapshot.value))
      const [dirty, setDirty] = useState(false)
      const [saveState, setSaveState] = useState('idle')
      const [pendingDate, setPendingDate] = useState('')
      const baselineRef = useRef(snapshot.value)
      const ready = snapshot.status === 'ready'
      const disabled = !ready || !snapshot.writable || saveState === 'saving'

      // Re-sync the draft when the Host state changes and nothing is unsaved.
      useEffect(() => {
        if (dirty || snapshot.value === baselineRef.current) return
        baselineRef.current = snapshot.value
        setDraft(draftFromSnapshotValue(snapshot.value))
      }, [snapshot.value, dirty])

      const errors = validateDraft(draft, t)
      const canSave = ready && snapshot.writable && dirty && errors.length === 0 && saveState !== 'saving'

      const markEdited = () => {
        setDirty(true)
        if (saveState !== 'idle') setSaveState('idle')
      }
      const editTop = (patch) => {
        setDraft(current => ({ ...current, ...patch }))
        markEdited()
      }
      const editRow = (rowKey, patch) => {
        setDraft(current => ({
          ...current,
          pricing: current.pricing.map(row => (row.key === rowKey ? { ...row, ...patch } : row)),
        }))
        markEdited()
      }
      const addRow = () => {
        configRowSeq += 1
        setDraft(current => ({
          ...current,
          pricing: [...current.pricing, {
            key: configRowSeq, model: '', unpriced: false,
            hitOff: '', hitPeak: '', missOff: '', missPeak: '', outOff: '', outPeak: '',
          }],
        }))
        markEdited()
      }
      const removeRow = (rowKey) => {
        setDraft(current => ({ ...current, pricing: current.pricing.filter(row => row.key !== rowKey) }))
        markEdited()
      }
      const addHoliday = () => {
        if (!DATE_PATTERN.test(pendingDate)) return
        setDraft(current => (current.holidays.includes(pendingDate)
          ? current
          : { ...current, holidays: [...current.holidays, pendingDate].sort() }))
        setPendingDate('')
        markEdited()
      }
      const removeHoliday = (date) => {
        setDraft(current => ({ ...current, holidays: current.holidays.filter(item => item !== date) }))
        markEdited()
      }
      const revert = () => {
        baselineRef.current = snapshot.value
        setDraft(draftFromSnapshotValue(snapshot.value))
        setPendingDate('')
        setDirty(false)
        setSaveState('idle')
      }
      const save = async () => {
        if (!canSave) return
        setSaveState('saving')
        try {
          const accepted = await form.mutate(opsFromDraft(draft), snapshot.revision)
          if (accepted) setDirty(false)
          setSaveState(accepted ? 'saved' : 'failed')
        } catch {
          setSaveState('failed')
        }
      }

      const statusNote = !ready
        ? h('p', { className: 'duc-config-status' },
          snapshot.status === 'loading' ? t('config.loading') : t('config.unavailable'))
        : !snapshot.writable
          ? h('p', { className: 'duc-config-status' }, t('config.readOnly'))
          : null

      const timeBasisRadio = (value, labelKey, hintKey) => h('label', { className: 'duc-config-radio', key: value },
        h('input', {
          type: 'radio',
          name: 'duc-config-time-basis',
          value,
          checked: draft.timeBasis === value,
          disabled,
          onChange: () => editTop({ timeBasis: value }),
        }),
        h('span', null,
          h('span', { className: 'duc-config-radio-label' }, t(labelKey)),
          h('span', { className: 'duc-config-radio-hint' }, t(hintKey))))

      return h('section', { className: 'duc-config', 'aria-label': t('config.title') },
        h('div', { className: 'duc-config-head' },
          ...(embedded ? [] : [h('h4', { className: 'duc-config-title' }, t('config.title'))]),
          h('p', { className: 'duc-config-intro' }, t('config.intro'))),
        ...(statusNote ? [statusNote] : []),
        ready && h(Fragment, null,
          h('div', { className: 'duc-config-group' },
            h('div', { className: 'duc-config-group-title' }, t('config.timeBasis')),
            h('div', { className: 'duc-config-radios' },
              timeBasisRadio('request', 'config.timeBasis.request', 'config.timeBasis.requestHint'),
              timeBasisRadio('settled', 'config.timeBasis.settled', 'config.timeBasis.settledHint')),
            h('p', { className: 'duc-config-hint' }, t('config.timeBasis.note'))),
          h('div', { className: 'duc-config-group' },
            h('div', { className: 'duc-config-field-label' }, t('config.decimals')),
            h('div', { className: 'duc-config-decimals' },
              h('input', {
                type: 'number',
                min: '0',
                max: '8',
                step: '1',
                value: draft.amountDecimals,
                disabled,
                'aria-label': t('config.decimals'),
                onChange: event => editTop({ amountDecimals: event.target.value }),
              }),
              h('span', { className: 'duc-config-hint' }, t('config.decimals.hint')))),
          h('div', { className: 'duc-config-group' },
            h('div', { className: 'duc-config-group-title' }, t('config.pricing')),
            h('p', { className: 'duc-config-hint' }, t('config.pricing.hint')),
            h('p', { className: 'duc-config-hint' }, t('config.pricing.builtin')),
            ...draft.pricing.map(row => h(ConfigPriceRow, {
              key: row.key,
              row,
              disabled,
              t,
              onChange: patch => editRow(row.key, patch),
              onRemove: () => removeRow(row.key),
            })),
            h('button', { type: 'button', className: 'duc-config-add', disabled, onClick: addRow },
              `+ ${t('config.pricing.add')}`)),
          h('div', { className: 'duc-config-group' },
            h('div', { className: 'duc-config-group-title' }, t('config.holidays')),
            h('p', { className: 'duc-config-hint' }, t('config.holidays.hint')),
            draft.holidays.length === 0
              ? h('p', { className: 'duc-config-hint' }, t('config.holidays.empty'))
              : h('div', { className: 'duc-config-chips' },
                draft.holidays.map(date => h('span', { className: 'duc-config-chip', key: date },
                  h('span', null, date),
                  h('button', {
                    type: 'button',
                    disabled,
                    'aria-label': `${t('config.holidays.remove')} ${date}`,
                    onClick: () => removeHoliday(date),
                  }, '×')))),
            h('div', { className: 'duc-config-holiday-add' },
              h('input', {
                type: 'date',
                value: pendingDate,
                disabled,
                'aria-label': t('config.holidays.add'),
                onChange: event => setPendingDate(event.target.value),
              }),
              h('button', {
                type: 'button',
                className: 'duc-config-add',
                disabled: disabled || !DATE_PATTERN.test(pendingDate),
                onClick: addHoliday,
              }, `+ ${t('config.holidays.add')}`))),
          h('div', { className: 'duc-config-foot' },
            errors.length > 0 && h('ul', { className: 'duc-config-errors' },
              errors.map((error, index) => h('li', { key: index }, error))),
            dirty && errors.length === 0
              ? h('span', { className: 'duc-config-unsaved' }, t('config.unsaved'))
              : null,
            saveState === 'saved' ? h('span', { className: 'duc-config-saved' }, t('config.saved')) : null,
            saveState === 'failed' ? h('span', { className: 'duc-config-failed' }, t('config.saveFailed')) : null,
            h('div', { className: 'duc-config-actions' },
              h('button', {
                type: 'button',
                className: 'duc-config-btn',
                disabled: disabled || !dirty,
                onClick: revert,
              }, t('config.revert')),
              h('button', {
                type: 'button',
                className: 'duc-config-btn duc-config-btn-primary',
                disabled: !canSave,
                onClick: save,
              }, saveState === 'saving' ? t('config.saving') : t('config.save')))))
      )
    }

    /**
     * `plugins.row.config` entry for this plugin's row: the row detail page's
     * one-liner in `summary` view, the settings form in `page` view. The page
     * owner supplies `form` only while the Host settings mirror exposes this
     * entry's namespace; without it the page explains why nothing is editable.
     */
    function RowConfigEntry({ t, view, form }) {
      if (view === 'summary') return t('config.rowSummary')
      if (!form) return h('p', { className: 'duc-config-status' }, t('config.unavailable'))
      return h(UsageCostConfigPage, { form, t })
    }

    /**
     * `plugins.bundle.config` entry: the plugin manager shows this section
     * directly on the bundle's detail page, so the settings entry is visible
     * without opening the row first. Unlike the row entry the slot passes no
     * form, so the component derives the same settings form from the Host
     * settings service and subscribes to it for live updates.
     */
    function makeBundleConfigEntry(ctx) {
      return function BundleConfigEntry({ t }) {
        const form = ctx.configForms.get(CONFIG_NS)
        const mirror = ctx.configForms.describe()
        const [, setFormVersion] = useState(0)
        useEffect(() => {
          const offForm = form.subscribe(() => setFormVersion(version => version + 1))
          const offMirror = mirror.subscribe(() => setFormVersion(version => version + 1))
          return () => { offForm(); offMirror() }
        }, [])
        // Mirror the row entry's guard: once the settings mirror has answered,
        // a missing namespace means the Host exposes nothing editable here.
        // While the mirror is still reading, the form shows its loading state.
        const mirrorSnapshot = mirror.getSnapshot()
        const served = mirrorSnapshot.view?.namespaces?.some(view => view.ns === CONFIG_NS) ?? false
        if (mirrorSnapshot.status === 'ready' && !served) {
          return h('p', { className: 'duc-config-status' }, t('config.unavailable'))
        }
        const pageForm = {
          state: form.getSnapshot(),
          mutate: (ops, revision) => form.mutate(ops, revision),
        }
        // A collapsed disclosure entry keeps the bundle page tidy. Native
        // <details> keeps the form mounted while collapsed, so an unsaved draft
        // survives toggling, and React re-renders never reset the
        // browser-managed `open` state.
        return h('details', { className: 'duc-config-disclosure' },
          h('summary', { className: 'duc-config-disclosure-summary' },
            h('span', { className: 'duc-config-disclosure-label' }, t('config.title')),
            h(DisclosureChevron)),
          h(UsageCostConfigPage, { form: pageForm, t, embedded: true }))
      }
    }

    return {
      inject: ['slots', 'locale', 'configForms'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'usage-cost: locale')
        ctx.effect(() => {
          const style = document.createElement('style')
          style.setAttribute('data-dsh-usage-cost', '')
          style.textContent = STYLE
          document.head.appendChild(style)
          return () => { style.remove() }
        }, 'usage-cost: styles')

        // Mirror ui-chat's performanceUsage preference: in compact mode both
        // plugin cost entries hide, while DSH handles its own native pills.
        let performanceMode = 'detailed'
        const modeListeners = new Set()
        const performanceUsage = {
          getSnapshot: () => performanceMode,
          subscribe: (listener) => {
            modeListeners.add(listener)
            return () => { modeListeners.delete(listener) }
          },
        }
        ctx.effect(() => {
          const chatSettings = ctx.configForms.get('ui-chat')
          const adopt = () => {
            const accepted = chatSettings.getSnapshot()?.value?.performanceUsage
            const next = accepted === 'compact' ? 'compact' : 'detailed'
            if (next === performanceMode) return
            performanceMode = next
            for (const listener of [...modeListeners]) listener()
          }
          adopt()
          const unsubscribe = chatSettings.subscribe(adopt)
          return () => {
            if (typeof unsubscribe === 'function') unsubscribe()
            modeListeners.clear()
          }
        }, 'usage-cost: performance usage preference')

        const pillInjection = () => ({ hooks: { performanceUsage } })
        // DSH's native Token 用量 control stays untouched. Add a separate
        // "累计费用" pill after it in the composer dock (same placement and
        // slot id as the cumulative-cost entry).
        ctx.slots.inject('conversation.composer.dock', () => ctx.slots.register({
          name: 'conversation.composer.dock',
          id: 'usage-cost',
          order: 2,
          locale: NS,
          inject: pillInjection,
        }, CumulativeCostPill))
        // DSH renders the turn "用量" trigger inside its private TurnTail
        // component and declares no slot inside that dialog. Its supported
        // extension point in the same action row is this ordered slot: the
        // cost pill joins that row; STYLE places it right of 用量 / left of
        // the clock via flex order after flattening DSH's end-info wrapper.
        ctx.slots.inject('conversation.chat.assistant-actions', () => ctx.slots.register({
          name: 'conversation.chat.assistant-actions',
          id: 'usage-cost',
          order: 20,
          locale: NS,
          inject: pillInjection,
        }, TurnCostAction))
        // Plugin manager: the row's configuration page. The Host settings
        // service exposes every volatile Config field of this active entry as
        // a namespace; the page edits them through the supplied form and
        // saves atomically. The projection reprices history on the next read.
        ctx.slots.inject('plugins.row.config', () => ctx.slots.register({
          name: 'plugins.row.config',
          key: CONFIG_KEY,
          locale: NS,
        }, RowConfigEntry))
        // Plugin manager: the bundle-level configuration section. Registering
        // it marks the bundle as configured, so its detail page shows the
        // settings form in normal flow right under the bundle summary — a
        // visible 设置 entry that does not depend on the row's small chevron
        // button. The row-level entry above stays for the row detail page.
        ctx.slots.inject('plugins.bundle.config', () => ctx.slots.register({
          name: 'plugins.bundle.config',
          key: '@skpc9/dsh-usage-cost',
          locale: NS,
        }, makeBundleConfigEntry(ctx)))
      },
    }
  },
})
