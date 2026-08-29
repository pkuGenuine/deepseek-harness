/** Package-owned invariant companion. @module @deepseek-ai/dsh-fork-provenance/invariant */

/* jscpd:ignore-start */
import type { Context } from '@deepseek-ai/cordis'
import type { InvariantInstaller } from '@deepseek-ai/dsh-invariants'

const PACKAGE_NAME = '@deepseek-ai/dsh-fork-provenance'

/** Cordis companion plugin name. */
export const name = 'fork-provenance-invariant'
/** Services required before the companion can reserve package ownership. */
export const inject = ['invariants']

/**
 * No runtime invariant: the service is the sole row writer and the storage
 * domain validates every durable relationship when it opens.
 */
const install: InvariantInstaller = Object.assign(() => {}, { inject: ['forkProvenance'] })

/**
 * Register this package's invariant companion.
 * @param ctx - Cordis context carrying the invariant registry.
 * @returns the installed registration disposer.
 */
export const apply = (ctx: Context): Promise<() => void> =>
  Promise.resolve(ctx.invariants.register(PACKAGE_NAME, install))
/* jscpd:ignore-end */
