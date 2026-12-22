import test from 'node:test'
import assert from 'node:assert/strict'

import {
  CONFIG_REFRESH_EVENT,
  DEFAULT_PRICING,
  OFFICIAL_HOLIDAYS,
  PROJECTION_KEY,
  applyUsageCostEvent,
  buildUsageCostView,
  createUsageCostProjection,
  extractSettlementUsage,
  findPrice,
  isPeakTime,
  resolveConfig,
  usageCostStateSchema,
  usageCostViewSchema,
} from '../usage-core.js'

const at = (text) => Date.parse(text)
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} != ${expected}`)

function messageEvent(time, turn, step, usage, options = {}) {
  return {
    type: 'assistant/message',
    seq: 99,
    time,
    data: {
      turn,
      step,
      usage,
      message: {
        role: 'assistant',
        source: options.source ?? { kind: 'model', provider: 'deepseek-account', model: 'deepseek-flash' },
        content: [],
      },
      stream: options.stream ?? [
        { type: 'chunk', time: time - 100, chunk: { type: 'block-start', index: 0, blockType: 'reasoning' } },
      ],
    },
  }
}

function attemptEvent(time, turn, step, usage, options = {}) {
  const event = messageEvent(time, turn, step, undefined, options)
  delete event.data.message
  delete event.data.usage
  event.type = 'assistant/attempt'
  event.data.stream = options.stream ?? [
    { type: 'chunk', time: time - 100, chunk: { type: 'block-start', index: 0, blockType: 'reasoning' } },
    { type: 'chunk', time: time - 1, chunk: { type: 'usage', usage } },
  ]
  return event
}

test('Beijing peak windows, weekends and statutory holidays', () => {
  assert.equal(isPeakTime(at('2026-12-22T08:59:59.999+08:00')), false)
  assert.equal(isPeakTime(at('2026-12-22T09:00:00.000+08:00')), true)
  assert.equal(isPeakTime(at('2026-12-22T11:59:59.999+08:00')), true)
  assert.equal(isPeakTime(at('2026-12-22T12:00:00.000+08:00')), false)
  assert.equal(isPeakTime(at('2026-12-22T13:59:59.999+08:00')), false)
  assert.equal(isPeakTime(at('2026-12-22T14:00:00.000+08:00')), true)
  assert.equal(isPeakTime(at('2026-12-22T17:59:59.999+08:00')), true)
  assert.equal(isPeakTime(at('2026-12-22T18:00:00.000+08:00')), false)

  // Saturday and Sunday are off-peak all day after the 2026-08-23 rule change.
  assert.equal(isPeakTime(at('2026-12-19T10:00:00+08:00')), false)
  assert.equal(isPeakTime(at('2026-12-20T15:00:00+08:00')), false)
  // Before that effective date, the weekend peak hours still applied.
  assert.equal(isPeakTime(at('2026-08-22T10:00:00+08:00')), true)
  assert.equal(isPeakTime(at('2026-08-23T10:00:00+08:00')), false)

  // A Thursday statutory holiday is off-peak all day.
  assert.equal(isPeakTime(at('2026-10-01T10:00:00+08:00')), false)
  assert.ok(OFFICIAL_HOLIDAYS.includes('2026-10-01'))
  assert.equal(isPeakTime(at('2026-10-01T10:00:00+08:00'), new Set()), true)
  // Extra configured holiday dates work the same way.
  assert.equal(isPeakTime(at('2027-03-01T10:00:00+08:00'), new Set(['2027-03-01'])), false)
})

test('built-in and configured prices resolve by longest model key', () => {
  const resolved = resolveConfig()
  assert.deepEqual(findPrice('deepseek-flash', resolved.pricingEntries).rates, DEFAULT_PRICING['deepseek-flash'])
  assert.deepEqual(findPrice('DeepSeek-V4-Pro-0813', resolved.pricingEntries).rates, DEFAULT_PRICING['deepseek-v4-pro'])
  assert.equal(findPrice('deepseek-v4-flash-vision-exp', resolved.pricingEntries).key, 'deepseek-v4-flash-vision-exp')
  assert.equal(findPrice('thinking-local-model', resolved.pricingEntries), null)

  const custom = resolveConfig({
    timeBasis: 'settled',
    pricing: {
      'my-local-model': { hit: [0.5, 1], miss: [2, 4], out: [8, 16] },
      'deepseek-flash': null,
    },
  })
  assert.equal(custom.timeBasis, 'settled')
  assert.equal(custom.amountDecimals, 2)
  assert.equal(findPrice('deepseek-flash', custom.pricingEntries), null)
  assert.deepEqual(findPrice('my-local-model', custom.pricingEntries).rates, {
    hit: [0.5, 1], miss: [2, 4], out: [8, 16],
  })
  assert.throws(() => resolveConfig({ timeBasis: 'now' }), /timeBasis/)
  assert.equal(resolveConfig({ amountDecimals: 0 }).amountDecimals, 0)
  assert.equal(resolveConfig({ amountDecimals: 6 }).amountDecimals, 6)
  assert.throws(() => resolveConfig({ amountDecimals: -1 }), /amountDecimals/)
  assert.throws(() => resolveConfig({ amountDecimals: 9 }), /amountDecimals/)
  assert.throws(() => resolveConfig({ amountDecimals: 2.5 }), /amountDecimals/)
  assert.throws(() => resolveConfig({ amountDecimals: '2' }), /amountDecimals/)
  assert.throws(() => resolveConfig({ pricing: { x: { hit: [1], miss: [1, 2], out: [1, 2] } } }), /hit/)
  assert.throws(() => resolveConfig({ extraHolidays: ['2027/01/01'] }), /extraHolidays/)
})

test('the fold extracts top-level and stream-reported usage', () => {
  const top = messageEvent(1000, 1, 1, {
    inputTokens: 12, outputTokens: 3, cacheReadTokens: 4, cacheWriteTokens: 0,
  })
  assert.deepEqual(extractSettlementUsage(top), {
    inputTokens: 12, outputTokens: 3, cacheReadTokens: 4, cacheWriteTokens: 0,
  })
  const streamed = messageEvent(1000, 1, 1, undefined)
  streamed.data.stream.push({
    type: 'chunk', time: 999,
    chunk: { type: 'usage', usage: { inputTokens: 7, outputTokens: 2, cacheReadTokens: 8 } },
  })
  assert.deepEqual(extractSettlementUsage(streamed), {
    inputTokens: 7, outputTokens: 2, cacheReadTokens: 8, cacheWriteTokens: 0,
  })
  const bad = messageEvent(1000, 1, 1, { inputTokens: -1, outputTokens: 2 })
  assert.equal(extractSettlementUsage(bad), null)
})

test('a config-refresh event invalidates the view without touching samples', () => {
  const projection = createUsageCostProjection()
  let state = projection.definition.init()
  state = applyUsageCostEvent(state, messageEvent(1000, 1, 1, {
    inputTokens: 10, outputTokens: 2, cacheReadTokens: 0, cacheWriteTokens: 0,
  }))
  assert.equal(state.samples.length, 1)

  const refreshed = applyUsageCostEvent(state, { type: CONFIG_REFRESH_EVENT, seq: 5, time: 2000, data: {} })
  assert.notEqual(refreshed, state, 'refresh must return a new state reference')
  assert.deepEqual(refreshed.samples, state.samples, 'refresh keeps the recorded samples')
  assert.deepEqual(refreshed.route, state.route)

  // Unknown event types still return the same reference (registry cheap path).
  assert.equal(applyUsageCostEvent(refreshed, { type: 'some/unknown-event', data: {} }), refreshed)

  // A volatile-style config reference reprices when its value changes, which
  // is what the refresh event makes the registry re-read after a settings save.
  let amountDecimals = 2
  const mutableConfig = { amountDecimals: { get: () => amountDecimals } }
  const volatileProjection = createUsageCostProjection(mutableConfig)
  const viewBefore = volatileProjection.definition.wire.view(state)
  assert.equal(viewBefore.amountDecimals, 2)
  amountDecimals = 4
  const viewAfter = volatileProjection.definition.wire.view(refreshed)
  assert.equal(viewAfter.amountDecimals, 4)
  assert.deepEqual(viewAfter.totals.tokens, viewBefore.totals.tokens)
})

test('a turn is priced from each request start and may split across periods', () => {
  const projection = createUsageCostProjection()
  let state = projection.definition.init()
  const offpeak = at('2026-12-22T13:59:50+08:00')
  const streamStart = at('2026-12-22T13:59:59+08:00')
  const settled = at('2026-12-22T14:00:05+08:00')
  const usage = { inputTokens: 1000, outputTokens: 2000, cacheReadTokens: 500000, cacheWriteTokens: 0 }

  state = applyUsageCostEvent(state, { type: 'request/header', time: offpeak, data: { header: { config: { provider: 'deepseek-account', model: 'deepseek-flash' } } } })
  state = applyUsageCostEvent(state, { type: 'request/context', time: offpeak, data: { provider: 'deepseek-account', model: 'deepseek-flash', contextWindow: 1_048_576 } })
  state = applyUsageCostEvent(state, { type: 'step/start', time: offpeak, data: { turn: 1, step: 1 } })
  state = applyUsageCostEvent(state, messageEvent(settled, 1, 1, usage, { stream: [{ type: 'chunk', time: streamStart, chunk: { type: 'block-start', index: 0, blockType: 'text' } }] }))
  assert.equal(state.samples[0].startedAt, streamStart)
  assert.equal(state.samples[0].settledAt, settled)
  assert.equal(state.samples[0].contextWindow, 1_048_576)

  let view = buildUsageCostView(state, projection.resolved)
  assert.equal(view.timeBasis, 'request')
  assert.equal(view.version, 2)
  assert.equal(view.amountDecimals, 2)
  assert.equal(view.turns[0].segments[0].period, 'offPeak')
  close(view.turns[0].costCny, 0.019)
  close(view.totals.costCny, 0.019)
  assert.equal(view.totals.complete, true)
  assert.equal(view.totals.tokens.total, 503_000)
  assert.equal(view.totals.contextUsedTokens, 503_000)
  assert.equal(view.totals.contextWindow, 1_048_576)
  assert.equal(usageCostViewSchema.parse(view).turns[0].turn, 1)

  const settledProjection = createUsageCostProjection({ timeBasis: 'settled' })
  view = buildUsageCostView(state, settledProjection.resolved)
  assert.equal(view.turns[0].segments[0].period, 'peak')
  close(view.totals.costCny, 0.038)
})

test('cache writes use the cache-miss rate and unknown models stay unpriced', () => {
  const projection = createUsageCostProjection()
  let state = projection.definition.init()
  const time = at('2026-12-22T13:00:00+08:00')
  state = applyUsageCostEvent(state, {
    type: 'assistant/message', time,
    data: {
      turn: 1, step: 1,
      usage: { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 1_000_000 },
      message: { role: 'assistant', source: { kind: 'model', provider: 'deepseek-account', model: 'deepseek-flash' } },
      stream: [],
    },
  })
  let view = buildUsageCostView(state, projection.resolved)
  close(view.totals.costCny, 1)
  assert.equal(view.totals.complete, true)

  state = applyUsageCostEvent(state, {
    type: 'assistant/message', time: time + 1000,
    data: {
      turn: 1, step: 2,
      usage: { inputTokens: 0, outputTokens: 100, cacheReadTokens: 0, cacheWriteTokens: 0 },
      message: { role: 'assistant', source: { kind: 'model', provider: 'ollama', model: 'qwen-local' } },
      stream: [],
    },
  })
  view = buildUsageCostView(state, projection.resolved)
  assert.equal(view.totals.complete, false)
  assert.equal(view.totals.unpricedAttempts, 1)
  assert.equal(view.totals.unpricedTokens, 100)
  assert.equal(view.totals.costCny, 1)
  const unknown = view.turns[0].segments.find(segment => segment.model === 'qwen-local')
  assert.equal(unknown.priced, false)
  assert.equal(unknown.unitPrices, null)
  assert.equal(unknown.costCny, 0)
  assert.equal(unknown.tokens.total, 100)
})

test('retries add usage while a later settlement replaces the same attempt', () => {
  const projection = createUsageCostProjection()
  let state = projection.definition.init()
  const time = at('2026-12-22T13:00:00+08:00')
  state = applyUsageCostEvent(state, { type: 'step/start', time, data: { turn: 1, step: 1 } })
  state = applyUsageCostEvent(state, attemptEvent(time + 100, 1, 1, { inputTokens: 100, outputTokens: 10 }))
  // Same attempt reports an updated sample (stream sample → final sample): replace, don't add.
  state = applyUsageCostEvent(state, messageEvent(time + 200, 1, 1, { inputTokens: 120, outputTokens: 12 }))
  assert.equal(state.samples.length, 1)
  assert.equal(state.samples[0].inputTokens, 120)
  assert.equal(state.samples[0].outputTokens, 12)

  state = applyUsageCostEvent(state, { type: 'llm/retry', time: time + 250, data: { turn: 1, step: 1, retry: 1 } })
  state = applyUsageCostEvent(state, { type: 'llm/retry-started', time: time + 300, data: { turn: 1, step: 1, retry: 1 } })
  state = applyUsageCostEvent(state, messageEvent(time + 400, 1, 1, { inputTokens: 80, outputTokens: 20 }))
  assert.equal(state.samples.length, 2)
  const view = buildUsageCostView(state, projection.resolved)
  assert.equal(view.totals.tokens.uncachedInput, 200)
  assert.equal(view.totals.tokens.output, 32)
  assert.equal(view.totals.attemptCount, 2)
  close(view.totals.costCny, (200 / 1_000_000) * 1 + (32 / 1_000_000) * 4)
  assert.equal(view.turns[0].attemptCount, 2)

  // Unrelated events keep the exact state reference (projection fast path).
  const same = applyUsageCostEvent(state, { type: 'tool/result', time: time + 500, data: {} })
  assert.equal(same, state)
})

test('turns aggregate independently and mixed-price turns expose sorted segments', () => {
  const projection = createUsageCostProjection()
  let state = projection.definition.init()
  const off = at('2026-12-22T13:00:00+08:00')
  const peak = at('2026-12-22T15:00:00+08:00')
  state = applyUsageCostEvent(state, { type: 'step/start', time: off, data: { turn: 1, step: 1 } })
  state = applyUsageCostEvent(state, messageEvent(off + 100, 1, 1, { inputTokens: 1_000_000, outputTokens: 0 }))
  state = applyUsageCostEvent(state, { type: 'step/start', time: peak, data: { turn: 2, step: 1 } })
  state = applyUsageCostEvent(state, messageEvent(peak + 100, 2, 1, { inputTokens: 1_000_000, outputTokens: 0 }))
  state = applyUsageCostEvent(state, { type: 'step/start', time: off + 1000, data: { turn: 2, step: 2 } })
  state = applyUsageCostEvent(state, messageEvent(off + 1100, 2, 2, { inputTokens: 0, outputTokens: 1_000_000 }))
  const view = buildUsageCostView(state, projection.resolved)
  assert.equal(view.turns.length, 2)
  assert.equal(view.turns[0].turn, 1)
  close(view.turns[0].costCny, 1)
  close(view.turns[1].costCny, 2 + 4)
  assert.deepEqual(view.turns[1].segments.map(segment => segment.period), ['offPeak', 'peak'])
  close(view.totals.costCny, 7)
  assert.equal(view.totals.turnCount, 2)
  assert.equal(view.totals.attemptCount, 3)
  assert.equal(usageCostStateSchema.parse(state), state)
  assert.equal(usageCostViewSchema.parse(view), view)
})

test('checkpoint schemas reject corrupt persisted records', () => {
  const projection = createUsageCostProjection()
  const state = projection.definition.init()
  assert.equal(usageCostStateSchema.parse(state), state)
  assert.equal(usageCostStateSchema.safeParse({ ...state, samples: [{ turn: -1 }] }).success, false)
  assert.equal(usageCostStateSchema.safeParse({ ...state, contextWindow: -5 }).success, false)
  const view = buildUsageCostView(state, projection.resolved)
  assert.equal(usageCostViewSchema.parse(view), view)
  assert.equal(usageCostViewSchema.safeParse({ ...view, totals: null }).success, false)
  assert.equal(usageCostViewSchema.safeParse({ ...view, amountDecimals: 9 }).success, false)
  assert.equal(usageCostViewSchema.safeParse({ ...view, amountDecimals: undefined }).success, false)
  const fourPlaces = createUsageCostProjection({ amountDecimals: 4 })
  assert.equal(buildUsageCostView(state, fourPlaces.resolved).amountDecimals, 4)
  assert.equal(projection.definition.key, PROJECTION_KEY)
})
