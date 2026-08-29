/** Package-owned invariant companion. @module @deepseek-ai/dsh-client-ui-fork-provenance/invariant */
/* jscpd:ignore-start */
import type { Context } from '@deepseek-ai/cordis'
import type { InvariantInstaller } from '@deepseek-ai/dsh-invariants'

const PACKAGE_NAME = '@deepseek-ai/dsh-client-ui-fork-provenance'
/** Cordis companion plugin name. */
export const name = 'client-ui-fork-provenance-invariant'
/** Service required before package ownership can be reserved. */
export const inject = ['invariants']

// The typed Remote owns request compatibility and the typed slot registry owns
// the render relationship; this package has no additional mutable relationship.
const install: InvariantInstaller = () => {}

/** Register this package's invariant companion. */
export const apply = (ctx: Context): Promise<() => void> =>
  Promise.resolve(ctx.invariants.register(PACKAGE_NAME, install))
/* jscpd:ignore-end */
