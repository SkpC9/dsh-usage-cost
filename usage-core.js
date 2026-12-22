/**
 * Pure pricing helpers and the session-log fold behind the Usage cost plugin.
 *
 * This module deliberately has no dependencies outside Node's language
 * primitives so the Host can load it from a linked local bundle and unit tests
 * can import it without booting DeepSeek Harness.
 */

export const PRICE_AS_OF = '2026-12-22'
export const PRICE_SOURCE_URL = 'https://api-docs.deepseek.com/zh-cn/quick_start/pricing/'

/** Amount display precision (digits after the decimal point), default to cents. */
export const DEFAULT_AMOUNT_DECIMALS = 2
export const MAX_AMOUNT_DECIMALS = 8

const BEIJING_OFFSET_MS = 8 * 60 * 60 * 1000
const WEEKEND_OFFPEAK_FROM_MS = Date.UTC(2026, 7, 22, 16, 0, 0) // 2026-08-23 00:00 Beijing
const HOLIDAY_OFFPEAK_FROM_MS = Date.UTC(2026, 8, 18, 16, 0, 0) // 2026-09-19 00:00 Beijing

/**
 * DeepSeek API list prices in CNY per million tokens.
 * Each tuple is [off-peak, peak]. Keep these plain values: the view is derived
 * from stored samples, so a future price edit reprices history without
 * invalidating checkpoints (which contain no money amounts).
 */
export const DEFAULT_PRICING = Object.freeze({
  'deepseek-flash': Object.freeze({
    hit: Object.freeze([0.02, 0.04]),
    miss: Object.freeze([1, 2]),
    out: Object.freeze([4, 8]),
  }),
  'deepseek-v4-flash': Object.freeze({
    hit: Object.freeze([0.02, 0.04]),
    miss: Object.freeze([1, 2]),
    out: Object.freeze([4, 8]),
  }),
  'deepseek-v4-flash-vision-exp': Object.freeze({
    hit: Object.freeze([0.02, 0.04]),
    miss: Object.freeze([1, 2]),
    out: Object.freeze([4, 8]),
  }),
  'deepseek-v4-pro': Object.freeze({
    hit: Object.freeze([0.15, 0.3]),
    miss: Object.freeze([4.5, 9]),
    out: Object.freeze([13.5, 27]),
  }),
})

/**
 * Statutory holiday dates (Beijing calendar days) published for 2026–2027.
 * Weekends and holidays are off-peak all day. Adjusted weekend workdays stay
 * off-peak too because the official rule says "weekends and holidays".
 */
export const OFFICIAL_HOLIDAYS = Object.freeze([
  '2026-01-01', '2026-01-02', '2026-01-03',
  '2026-02-15', '2026-02-16', '2026-02-17', '2026-02-18', '2026-02-19',
  '2026-02-20', '2026-02-21', '2026-02-22', '2026-02-23',
  '2026-04-04', '2026-04-05', '2026-04-06',
  '2026-05-01', '2026-05-02', '2026-05-03', '2026-05-04', '2026-05-05',
  '2026-06-19', '2026-06-20', '2026-06-21',
  '2026-09-25', '2026-09-26', '2026-09-27',
  '2026-10-01', '2026-10-02', '2026-10-03', '2026-10-04',
  '2026-10-05', '2026-10-06', '2026-10-07',
  '2027-01-01', '2027-01-02', '2027-01-03',
  '2027-02-05', '2027-02-06', '2027-02-07', '2027-02-08', '2027-02-09',
  '2027-02-10', '2027-02-11', '2027-02-12', '2027-02-13',
  '2027-04-03', '2027-04-04', '2027-04-05',
  '2027-05-01', '2027-05-02', '2027-05-03', '2027-05-04', '2027-05-05',
  '2027-06-09',
  '2027-09-15',
  '2027-10-01', '2027-10-02', '2027-10-03', '2027-10-04',
  '2027-10-05', '2027-10-06', '2027-10-07',
])

/** Projection key shared by the Host and Client halves. */
export const PROJECTION_KEY = 'usageCost'

/** Monotonic shape version for persisted projection checkpoints. */
export const PROJECTION_STATE_VERSION = 1

/**
 * Legacy config-refresh signal types. Pre-1.0.0 builds appended one per
 * settings save so connected clients would republish their cached view
 * immediately. 1.0.0 removes the write entirely (settings apply after a DSH
 * restart, by user decision), but the fold keeps accepting both spellings:
 * sessions logged by 0.6.x / early 1.0.0 builds still contain them and must
 * stay reopenable and foldable. The marked form was written with
 * `appendPluginRecord()` (envelope `ignorable: true`, required by the harness
 * stored-log validator); the plain form predates that and was repaired in
 * place by the maintenance script when found unmarked.
 */
export const CONFIG_REFRESH_EVENT = 'plugin:usage-cost/config-refresh'

/** Pre-1.0.0 plain type name; old logs still hold it, repaired with ignorable. */
export const CONFIG_REFRESH_EVENT_LEGACY = 'usage-cost/config-refresh'

const TOKEN_FIELDS = ['uncachedInput', 'cacheRead', 'cacheWrite', 'output']
const TOKEN_FIELD_NAMES = {
  uncachedInput: 'uncachedInputTokens',
  cacheRead: 'cacheReadTokens',
  cacheWrite: 'cacheWriteTokens',
  output: 'outputTokens',
}

function isCount(value) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

function isFiniteNonNegative(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
}

function emptyTokens() {
  return {
    uncachedInput: 0,
    cacheRead: 0,
    cacheWrite: 0,
    output: 0,
    total: 0,
  }
}

function addTokenTotals(bucket, sample) {
  bucket.uncachedInput += sample.uncachedInputTokens
  bucket.cacheRead += sample.cacheReadTokens
  bucket.cacheWrite += sample.cacheWriteTokens
  bucket.output += sample.outputTokens
}

function finishTokens(bucket) {
  bucket.total = bucket.uncachedInput + bucket.cacheRead + bucket.cacheWrite + bucket.output
  return bucket
}

function sampleTokenTotals(sample) {
  return finishTokens({
    uncachedInput: sample.inputTokens,
    cacheRead: sample.cacheReadTokens,
    cacheWrite: sample.cacheWriteTokens,
    output: sample.outputTokens,
  })
}

function roundCost(value) {
  // View money as CNY rounded to 1e-10 yuan; display rounds further.
  return Math.round((value + Number.EPSILON) * 1e10) / 1e10
}

function clonePricingEntry(entry) {
  return {
    hit: [entry.hit[0], entry.hit[1]],
    miss: [entry.miss[0], entry.miss[1]],
    out: [entry.out[0], entry.out[1]],
  }
}

function validatePriceTuple(value, label) {
  if (!Array.isArray(value) || value.length !== 2
    || !isFiniteNonNegative(value[0]) || !isFiniteNonNegative(value[1])) {
    throw new Error(`dsh-usage-cost: ${label} must be [offPeak, peak] non-negative numbers`)
  }
  return [value[0], value[1]]
}

/**
 * Merge user overrides into the built-in list prices and normalize the
 * schedule-related config. A malformed override fails activation loudly.
 */
export function resolveConfig(rawConfig) {
  const raw = rawConfig !== null && typeof rawConfig === 'object' && !Array.isArray(rawConfig)
    ? rawConfig
    : {}
  const timeBasis = raw.timeBasis === undefined ? 'request' : raw.timeBasis
  if (timeBasis !== 'request' && timeBasis !== 'settled') {
    throw new Error('dsh-usage-cost: timeBasis must be "request" or "settled"')
  }
  const amountDecimals = raw.amountDecimals === undefined ? DEFAULT_AMOUNT_DECIMALS : raw.amountDecimals
  if (!Number.isInteger(amountDecimals) || amountDecimals < 0 || amountDecimals > MAX_AMOUNT_DECIMALS) {
    throw new Error(`dsh-usage-cost: amountDecimals must be an integer between 0 and ${MAX_AMOUNT_DECIMALS}`)
  }
  const pricing = {}
  for (const [model, entry] of Object.entries(DEFAULT_PRICING)) pricing[model] = clonePricingEntry(entry)
  if (raw.pricing !== undefined) {
    if (raw.pricing === null || typeof raw.pricing !== 'object' || Array.isArray(raw.pricing)) {
      throw new Error('dsh-usage-cost: pricing must map model names to { hit, miss, out }')
    }
    for (const [rawModel, rawEntry] of Object.entries(raw.pricing)) {
      const model = rawModel.trim().toLowerCase()
      if (model === '') throw new Error('dsh-usage-cost: pricing model names must not be empty')
      if (rawEntry === null) {
        delete pricing[model]
        continue
      }
      if (typeof rawEntry !== 'object' || Array.isArray(rawEntry)) {
        throw new Error(`dsh-usage-cost: pricing.${rawModel} must be an object or null`)
      }
      pricing[model] = {
        hit: validatePriceTuple(rawEntry.hit, `pricing.${rawModel}.hit`),
        miss: validatePriceTuple(rawEntry.miss, `pricing.${rawModel}.miss`),
        out: validatePriceTuple(rawEntry.out, `pricing.${rawModel}.out`),
      }
    }
  }
  const holidays = new Set(OFFICIAL_HOLIDAYS)
  if (raw.extraHolidays !== undefined) {
    if (!Array.isArray(raw.extraHolidays)) {
      throw new Error('dsh-usage-cost: extraHolidays must be an array of YYYY-MM-DD dates')
    }
    for (const day of raw.extraHolidays) {
      if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) {
        throw new Error('dsh-usage-cost: extraHolidays must contain YYYY-MM-DD dates')
      }
      holidays.add(day)
    }
  }
  return {
    timeBasis,
    amountDecimals,
    pricing,
    pricingEntries: Object.entries(pricing).sort((a, b) => b[0].length - a[0].length),
    holidays,
  }
}

function beijingDateParts(timeMs) {
  const date = new Date(timeMs + BEIJING_OFFSET_MS)
  const year = date.getUTCFullYear()
  const month = String(date.getUTCMonth() + 1).padStart(2, '0')
  const day = String(date.getUTCDate()).padStart(2, '0')
  return {
    isoDay: `${year}-${month}-${day}`,
    weekday: date.getUTCDay(),
    hour: date.getUTCHours(),
  }
}

/**
 * Whether one instant is in a DeepSeek peak window.
 * Peak = Beijing weekday 09:00–12:00 or 14:00–18:00, excluding statutory
 * holidays. Weekends and holidays are off-peak all day. The effective dates
 * follow the official 2026 schedule changes.
 */
export function isPeakTime(timeMs, holidays = new Set(OFFICIAL_HOLIDAYS)) {
  if (typeof timeMs !== 'number' || !Number.isFinite(timeMs)) return false
  const parts = beijingDateParts(timeMs)
  if (timeMs >= WEEKEND_OFFPEAK_FROM_MS && (parts.weekday === 0 || parts.weekday === 6)) return false
  if (timeMs >= HOLIDAY_OFFPEAK_FROM_MS && holidays.has(parts.isoDay)) return false
  return (parts.hour >= 9 && parts.hour < 12) || (parts.hour >= 14 && parts.hour < 18)
}

/** Find the longest matching model price key (case-insensitive substring). */
export function findPrice(model, pricingEntries) {
  if (typeof model !== 'string' || model === '') return null
  const needle = model.toLowerCase()
  for (const [key, rates] of pricingEntries) {
    if (needle.includes(key)) return { key, rates }
  }
  return null
}

function lastUsageInStream(stream) {
  if (!Array.isArray(stream)) return undefined
  for (let index = stream.length - 1; index >= 0; index -= 1) {
    const record = stream[index]
    if (record !== null && typeof record === 'object'
      && record.type === 'chunk' && record.chunk !== null && typeof record.chunk === 'object'
      && record.chunk.type === 'usage') {
      return record.chunk.usage
    }
  }
  return undefined
}

function firstStreamTime(stream) {
  if (!Array.isArray(stream)) return null
  for (const record of stream) {
    if (record === null || typeof record !== 'object') continue
    if (typeof record.time === 'number' && Number.isFinite(record.time)) return record.time
    if (typeof record.time0 === 'number' && Number.isFinite(record.time0)) return record.time0
  }
  return null
}

/**
 * Normalize the provider-reported usage on a settlement event. The shape and
 * replacement semantics mirror @deepseek-ai/dsh-token-meter's tokenUsage fold,
 * so token totals stay aligned with DSH's built-in meter.
 */
export function extractSettlementUsage(event) {
  if (event === null || typeof event !== 'object') return null
  if (event.type !== 'assistant/message' && event.type !== 'assistant/attempt') return null
  const data = event.data !== null && typeof event.data === 'object' ? event.data : {}
  const usage = event.type === 'assistant/message' && data.usage !== undefined && data.usage !== null
    ? data.usage
    : lastUsageInStream(data.stream)
  if (usage === null || typeof usage !== 'object') return null
  if (!isCount(usage.inputTokens) || !isCount(usage.outputTokens)) return null
  const cacheRead = usage.cacheReadTokens === undefined || usage.cacheReadTokens === null
    ? 0 : usage.cacheReadTokens
  const cacheWrite = usage.cacheWriteTokens === undefined || usage.cacheWriteTokens === null
    ? 0 : usage.cacheWriteTokens
  if (!isCount(cacheRead) || !isCount(cacheWrite)) return null
  return {
    inputTokens: usage.inputTokens,
    outputTokens: usage.outputTokens,
    cacheReadTokens: cacheRead,
    cacheWriteTokens: cacheWrite,
  }
}

function emptyState() {
  return {
    samples: [],
    last: null,
    route: { provider: '', model: '' },
    contextWindow: 0,
    activeStep: null,
  }
}

function sameSample(left, right) {
  return left.turn === right.turn
    && left.step === right.step
    && left.startedAt === right.startedAt
    && left.settledAt === right.settledAt
    && left.provider === right.provider
    && left.model === right.model
    && left.inputTokens === right.inputTokens
    && left.outputTokens === right.outputTokens
    && left.cacheReadTokens === right.cacheReadTokens
    && left.cacheWriteTokens === right.cacheWriteTokens
    && left.contextWindow === right.contextWindow
}

/**
 * Pure fold of one durable Session event. Unrelated events return the same
 * state reference, which is the projection registry's cheap-path contract.
 */
export function applyUsageCostEvent(state, event) {
  if (event === null || typeof event !== 'object') return state
  const type = event.type

  // A config refresh carries no data: a new state reference with the same
  // samples marks the fold result changed, so the registry rebuilds the view
  // (which re-reads the volatile config) and pushes a fresh frame. Legacy
  // logs hold the plain type name; both are inert invalidation signals.
  if (type === CONFIG_REFRESH_EVENT || type === CONFIG_REFRESH_EVENT_LEGACY) return { ...state }

  if (type === 'request/header') {
    const config = event.data?.header?.config
    const provider = typeof config?.provider === 'string' ? config.provider : ''
    const model = typeof config?.model === 'string' ? config.model : ''
    if (provider === state.route.provider && model === state.route.model) return state
    return { ...state, route: { provider, model } }
  }

  if (type === 'request/context') {
    const contextWindow = event.data?.contextWindow
    if (!(Number.isSafeInteger(contextWindow) && contextWindow > 0)) return state
    if (contextWindow === state.contextWindow) return state
    return { ...state, contextWindow }
  }

  if (type === 'step/start') {
    const turn = event.data?.turn
    const step = event.data?.step
    if (!isCount(turn) || !isCount(step) || !Number.isFinite(event.time)) return state
    return { ...state, activeStep: { turn, step, startedAt: event.time } }
  }

  if (type === 'step/end' || type === 'turn/end') {
    if (state.activeStep === null) return state
    if (type === 'turn/end') return { ...state, activeStep: null }
    if (event.data?.turn === state.activeStep.turn && event.data?.step === state.activeStep.step) {
      return { ...state, activeStep: null }
    }
    return state
  }

  if (type === 'llm/retry-started') {
    const turn = event.data?.turn
    const step = event.data?.step
    let next = state
    if (next.last !== null && next.last.turn === turn && next.last.step === step) {
      next = { ...next, last: null }
    }
    if (next.activeStep !== null && next.activeStep.turn === turn && next.activeStep.step === step
      && Number.isFinite(event.time)) {
      next = { ...next, activeStep: { ...next.activeStep, startedAt: event.time } }
    }
    return next
  }

  if (type === 'assistant/message' || type === 'assistant/attempt') {
    const usage = extractSettlementUsage(event)
    if (usage === null) return state
    const turn = event.data?.turn
    const step = event.data?.step
    if (!isCount(turn) || !isCount(step)) return state
    const message = type === 'assistant/message' ? event.data?.message : undefined
    const source = message !== null && typeof message === 'object' ? message.source : undefined
    const provider = typeof source?.provider === 'string' && source.provider !== ''
      ? source.provider : state.route.provider
    const model = typeof source?.model === 'string' && source.model !== ''
      ? source.model : state.route.model
    const started = firstStreamTime(event.data?.stream)
      ?? (state.activeStep !== null && state.activeStep.turn === turn && state.activeStep.step === step
        ? state.activeStep.startedAt : event.time)
    if (!Number.isFinite(started) || !Number.isFinite(event.time)) return state
    const record = {
      turn,
      step,
      startedAt: started,
      settledAt: event.time,
      provider,
      model,
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
      cacheReadTokens: usage.cacheReadTokens,
      cacheWriteTokens: usage.cacheWriteTokens,
      contextWindow: state.contextWindow,
    }
    if (state.last !== null && state.last.turn === turn && state.last.step === step) {
      const index = state.last.index
      if (index >= 0 && index < state.samples.length && sameSample(state.samples[index], record)) return state
      const samples = state.samples.slice()
      samples[index] = record
      return { ...state, samples }
    }
    const index = state.samples.length
    return {
      ...state,
      samples: state.samples.concat(record),
      last: { turn, step, index },
    }
  }

  return state
}

function assertTokens(tokens, label) {
  if (tokens === null || typeof tokens !== 'object') throw new Error(`dsh-usage-cost: ${label} tokens missing`)
  for (const field of [...TOKEN_FIELDS, 'total']) {
    if (!isCount(tokens[field])) throw new Error(`dsh-usage-cost: ${label}.${field} must be a non-negative safe integer`)
  }
  if (fieldSum(tokens) !== tokens.total) {
    throw new Error(`dsh-usage-cost: ${label}.total does not match its token buckets`)
  }
}

function fieldSum(tokens) {
  return TOKEN_FIELDS.reduce((sum, field) => sum + tokens[field], 0)
}

function assertSegment(segment, label) {
  if (segment === null || typeof segment !== 'object') throw new Error(`dsh-usage-cost: ${label} missing`)
  if (segment.period !== 'offPeak' && segment.period !== 'peak') throw new Error(`dsh-usage-cost: ${label}.period invalid`)
  if (typeof segment.model !== 'string' || typeof segment.provider !== 'string') throw new Error(`dsh-usage-cost: ${label} route invalid`)
  if (!isCount(segment.attempts) || !isCount(segment.unpricedTokens)) throw new Error(`dsh-usage-cost: ${label} counters invalid`)
  if (typeof segment.priced !== 'boolean' || !isFiniteNonNegative(segment.costCny)) throw new Error(`dsh-usage-cost: ${label} pricing invalid`)
  assertTokens(segment.tokens, `${label}.tokens`)
  if (segment.unitPrices !== null) {
    if (typeof segment.unitPrices !== 'object') throw new Error(`dsh-usage-cost: ${label}.unitPrices invalid`)
    for (const key of ['hit', 'miss', 'out']) {
      if (!isFiniteNonNegative(segment.unitPrices[key])) throw new Error(`dsh-usage-cost: ${label}.unitPrices.${key} invalid`)
    }
  }
}

function assertAggregate(aggregate, label) {
  assertTokens(aggregate.tokens, `${label}.tokens`)
  if (!isFiniteNonNegative(aggregate.costCny) || !isCount(aggregate.unpricedTokens)
    || !isCount(aggregate.unpricedAttempts) || !isCount(aggregate.attemptCount)
    || typeof aggregate.complete !== 'boolean' || !Array.isArray(aggregate.segments)) {
    throw new Error(`dsh-usage-cost: ${label} aggregate invalid`)
  }
  for (const [index, segment] of aggregate.segments.entries()) assertSegment(segment, `${label}.segments[${index}]`)
}

/** Validator accepted by the projection registry at its parse() call site. */
export const usageCostViewSchema = {
  parse(value) {
    if (value === null || typeof value !== 'object' || value.version !== 2) {
      throw new Error('dsh-usage-cost: invalid usageCost view')
    }
    if (value.timeBasis !== 'request' && value.timeBasis !== 'settled') {
      throw new Error('dsh-usage-cost: invalid view.timeBasis')
    }
    if (!Number.isInteger(value.amountDecimals) || value.amountDecimals < 0 || value.amountDecimals > MAX_AMOUNT_DECIMALS) {
      throw new Error('dsh-usage-cost: invalid view.amountDecimals')
    }
    if (!Array.isArray(value.turns)) throw new Error('dsh-usage-cost: invalid view.turns')
    assertAggregate(value.totals, 'totals')
    for (const [index, turn] of value.turns.entries()) {
      if (!isCount(turn.turn)) throw new Error(`dsh-usage-cost: turns[${index}].turn invalid`)
      assertAggregate(turn, `turns[${index}]`)
      if (!isFiniteNonNegative(turn.startedAt) || !isFiniteNonNegative(turn.settledAt)) {
        throw new Error(`dsh-usage-cost: turns[${index}] timestamps invalid`)
      }
      if (turn.contextUsedTokens !== null && !isCount(turn.contextUsedTokens)) throw new Error('dsh-usage-cost: contextUsedTokens invalid')
      if (turn.contextWindow !== null && !isCount(turn.contextWindow)) throw new Error('dsh-usage-cost: contextWindow invalid')
    }
    if (value.totals.contextUsedTokens !== null && !isCount(value.totals.contextUsedTokens)) throw new Error('dsh-usage-cost: totals.contextUsedTokens invalid')
    if (value.totals.contextWindow !== null && !isCount(value.totals.contextWindow)) throw new Error('dsh-usage-cost: totals.contextWindow invalid')
    return value
  },
  safeParse(value) {
    try { return { success: true, data: this.parse(value) } } catch (error) { return { success: false, error } }
  },
}

function assertSample(value, index) {
  if (value === null || typeof value !== 'object') throw new Error(`dsh-usage-cost: samples[${index}] invalid`)
  for (const key of ['turn', 'step', 'inputTokens', 'outputTokens', 'cacheReadTokens', 'cacheWriteTokens', 'contextWindow']) {
    if (!isCount(value[key])) throw new Error(`dsh-usage-cost: samples[${index}].${key} invalid`)
  }
  if (!Number.isFinite(value.startedAt) || !Number.isFinite(value.settledAt)) {
    throw new Error(`dsh-usage-cost: samples[${index}] timestamps invalid`)
  }
  if (typeof value.provider !== 'string' || typeof value.model !== 'string') {
    throw new Error(`dsh-usage-cost: samples[${index}] route invalid`)
  }
}

/** Validator for checkpoint restore; mirrors the state produced above. */
export const usageCostStateSchema = {
  parse(value) {
    if (value === null || typeof value !== 'object' || !Array.isArray(value.samples)) {
      throw new Error('dsh-usage-cost: invalid usageCost state')
    }
    value.samples.forEach(assertSample)
    if (value.last !== null) {
      if (value.last === null || typeof value.last !== 'object' || !isCount(value.last.turn)
        || !isCount(value.last.step) || !isCount(value.last.index) || value.last.index >= value.samples.length) {
        throw new Error('dsh-usage-cost: invalid usageCost state.last')
      }
    }
    if (value.route === null || typeof value.route !== 'object'
      || typeof value.route.provider !== 'string' || typeof value.route.model !== 'string') {
      throw new Error('dsh-usage-cost: invalid usageCost state.route')
    }
    if (!isCount(value.contextWindow)) throw new Error('dsh-usage-cost: invalid usageCost state.contextWindow')
    if (value.activeStep !== null && (typeof value.activeStep !== 'object'
      || !isCount(value.activeStep.turn) || !isCount(value.activeStep.step)
      || !Number.isFinite(value.activeStep.startedAt))) {
      throw new Error('dsh-usage-cost: invalid usageCost state.activeStep')
    }
    return value
  },
  safeParse(value) {
    try { return { success: true, data: this.parse(value) } } catch (error) { return { success: false, error } }
  },
}

function addSegment(map, key, sample, period, rates, tokens, cost, priced) {
  let segment = map.get(key)
  if (segment === undefined) {
    segment = {
      period,
      provider: sample.provider,
      model: sample.model,
      attempts: 0,
      tokens: emptyTokens(),
      costCny: 0,
      priced,
      unpricedTokens: 0,
      unitPrices: rates === null ? null : {
        hit: rates.hit[period === 'peak' ? 1 : 0],
        miss: rates.miss[period === 'peak' ? 1 : 0],
        out: rates.out[period === 'peak' ? 1 : 0],
      },
    }
    map.set(key, segment)
  }
  segment.attempts += 1
  for (const field of TOKEN_FIELDS) segment.tokens[field] += tokens[field]
  segment.tokens.total = fieldSum(segment.tokens)
  segment.costCny += cost
  if (!priced) {
    segment.priced = false
    segment.unpricedTokens += tokens.total
  }
  return segment
}

function sortedSegments(map) {
  const periodRank = { offPeak: 0, peak: 1 }
  return [...map.values()]
    .map(segment => ({ ...segment, costCny: roundCost(segment.costCny) }))
    .sort((left, right) => periodRank[left.period] - periodRank[right.period]
      || left.model.localeCompare(right.model)
      || left.provider.localeCompare(right.provider))
}

function createAggregate() {
  return {
    tokens: emptyTokens(),
    costCny: 0,
    attemptCount: 0,
    unpricedTokens: 0,
    unpricedAttempts: 0,
    complete: true,
    segments: [],
    contextUsedTokens: null,
    contextWindow: null,
  }
}

function addToAggregate(aggregate, tokens, cost, priced, sample) {
  for (const field of TOKEN_FIELDS) aggregate.tokens[field] += tokens[field]
  aggregate.tokens.total += tokens.total
  aggregate.costCny += cost
  aggregate.attemptCount += 1
  if (!priced) {
    aggregate.unpricedTokens += tokens.total
    aggregate.unpricedAttempts += 1
    aggregate.complete = false
  }
  const used = tokens.total
  aggregate.contextUsedTokens = used
  aggregate.contextWindow = sample.contextWindow > 0 ? sample.contextWindow : null
}

/**
 * Turn stored provider samples into the client-safe, fully priced view.
 * Settings are applied here (not in apply), so checkpoints never contain
 * prices and overriding a price reprices all recorded attempts.
 */
export function buildUsageCostView(state, resolved) {
  const totals = createAggregate()
  const turnsByNumber = new Map()
  const totalSegments = new Map()
  for (const sample of state.samples) {
    const tokens = sampleTokenTotals(sample)
    const priceTime = resolved.timeBasis === 'settled' ? sample.settledAt : sample.startedAt
    const period = isPeakTime(priceTime, resolved.holidays) ? 'peak' : 'offPeak'
    const found = findPrice(sample.model, resolved.pricingEntries)
    const index = period === 'peak' ? 1 : 0
    let cost = 0
    if (found !== null) {
      cost = roundCost(
        (tokens.cacheRead / 1_000_000) * found.rates.hit[index]
        + ((tokens.uncachedInput + tokens.cacheWrite) / 1_000_000) * found.rates.miss[index]
        + (tokens.output / 1_000_000) * found.rates.out[index],
      )
    }
    const priced = found !== null
    let turn = turnsByNumber.get(sample.turn)
    if (turn === undefined) {
      turn = { ...createAggregate(), turn: sample.turn, startedAt: sample.startedAt, settledAt: sample.settledAt, segmentMap: new Map() }
      turnsByNumber.set(sample.turn, turn)
    }
    turn.startedAt = Math.min(turn.startedAt, sample.startedAt)
    turn.settledAt = Math.max(turn.settledAt, sample.settledAt)
    addToAggregate(turn, tokens, cost, priced, sample)
    addToAggregate(totals, tokens, cost, priced, sample)
    const key = `${period}\u0000${sample.model}\u0000${sample.provider}`
    addSegment(turn.segmentMap, key, sample, period, found?.rates ?? null, tokens, cost, priced)
    addSegment(totalSegments, key, sample, period, found?.rates ?? null, tokens, cost, priced)
  }
  totals.costCny = roundCost(totals.costCny)
  totals.segments = sortedSegments(totalSegments)
  totals.turnCount = turnsByNumber.size
  const turns = [...turnsByNumber.values()]
    .sort((left, right) => left.turn - right.turn)
    .map((turn) => {
      const { segmentMap, ...rest } = turn
      return {
        ...rest,
        costCny: roundCost(rest.costCny),
        segments: sortedSegments(segmentMap),
      }
    })
  return {
    version: 2,
    timeBasis: resolved.timeBasis,
    amountDecimals: resolved.amountDecimals,
    priceAsOf: PRICE_AS_OF,
    priceSourceUrl: PRICE_SOURCE_URL,
    totals: {
      ...totals,
      tokens: finishTokens(totals.tokens),
    },
    turns: turns.map(turn => ({ ...turn, tokens: finishTokens(turn.tokens) })),
  }
}

/**
 * Unwrap Cordis volatile-config references into plain data. Ordinary values
 * (saved configs, unit tests) pass through untouched; volatile fields arrive
 * as `.get()`-bearing references and are read at their current value.
 * @param value - Config value, possibly containing volatile references.
 * @returns Plain JSON-shaped data.
 */
export function unwrapConfigReferences(value) {
  if (value !== null && typeof value === 'object' && typeof value.get === 'function') {
    return unwrapConfigReferences(value.get())
  }
  if (Array.isArray(value)) return value.map(unwrapConfigReferences)
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, unwrapConfigReferences(child)]))
  }
  return value
}

/** The projection unit registered with ctx.sessionProjections. */
export function createUsageCostProjection(rawConfig) {
  // Validate eagerly so a malformed config fails activation loudly.
  const resolved = resolveConfig(unwrapConfigReferences(rawConfig))
  return {
    resolved,
    definition: {
      key: PROJECTION_KEY,
      stateVersion: PROJECTION_STATE_VERSION,
      stateSchema: usageCostStateSchema,
      init: () => emptyState(),
      apply: applyUsageCostEvent,
      wire: {
        viewSchema: usageCostViewSchema,
        // Re-read the config on every view build: volatile settings edits take
        // effect on the next read and reprice recorded history, while the
        // checkpoint keeps holding samples only.
        view: (state) => buildUsageCostView(state, resolveConfig(unwrapConfigReferences(rawConfig))),
        summary: false,
      },
    },
  }
}
