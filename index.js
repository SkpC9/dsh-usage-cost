/**
 * Host half: declare the pricing/time-basis Config schema and register the
 * usageCost session projection. The projection folds provider-reported token
 * usage from the durable Session log and prices each attempt at its own
 * request/settlement time. Rendering lives in client.js.
 */
import z from '@deepseek-ai/schemastery'
import { createUsageCostProjection } from './usage-core.js'

/** The projection registry; the plugin writes nothing into session logs. */
export const inject = ['sessionProjections']

/**
 * One [offPeak, peak] price pair in CNY per million tokens. The transform
 * keeps the tuple strict (exactly two finite non-negative numbers) even
 * though schemastery tuples tolerate short arrays.
 */
const priceTuple = z.transform(
  z.tuple([z.number().min(0), z.number().min(0)]),
  value => {
    if (!Array.isArray(value) || value.length !== 2
      || value.some(item => typeof item !== 'number' || !Number.isFinite(item))) {
      throw new Error('dsh-usage-cost: price must be [offPeak, peak] numbers')
    }
    return value
  },
)

/** One model price override: { hit, miss, out }, each [offPeak, peak]. */
const priceEntry = z.object({ hit: priceTuple, miss: priceTuple, out: priceTuple })

/**
 * User-editable configuration, exposed on the plugin's DSH configuration page.
 * Every field is `.volatile()`: saving applies in place without restarting the
 * plugin, and the projection re-reads the values at view time, so price edits
 * reprice recorded history (the checkpoint never holds money). Connected
 * clients pick the new values up on the next session event or after a DSH
 * restart; by user decision 1.0.0 writes no synthetic session events for this.
 */
export const Config = z.object({
  /** Which instant classifies an attempt into the peak/off-peak window (Beijing time). */
  timeBasis: z.union(['request', 'settled']).default('request').volatile(),
  /** Digits after the decimal point for displayed amounts (0-8, default cents). */
  amountDecimals: z.number().step(1).min(0).max(8).default(2).volatile(),
  /**
   * Model substring -> price override (CNY per million tokens, [offPeak, peak]).
   * A key replaces the built-in price for matching models; `null` removes the
   * built-in price so matching models show 未计价.
   */
  pricing: z.dict(z.union([priceEntry, z.never()])).volatile(),
  /** Extra statutory-holiday dates (YYYY-MM-DD) treated as off-peak all day. */
  extraHolidays: z.array(z.string()).volatile(),
})

/**
 * Register the projection. The owning Cordis fiber releases it on unload or
 * profile recomposition; no global listeners or files are created.
 * @param ctx - Host plugin context.
 * @param config - Resolved row config. Volatile fields arrive as references
 *   that the projection reads at view time, so settings edits reprice history.
 */
export async function apply(ctx, config = {}) {
  const { definition } = createUsageCostProjection(config)
  await ctx.sessionProjections.register(definition)
}
