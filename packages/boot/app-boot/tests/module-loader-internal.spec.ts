import { describe, expect, it } from 'vitest'
import { ModuleLoader } from '@deepseek-ai/cordis-plugin-loader/src/internal.ts'

describe('ModuleLoader.fromInternal', () => {
  it('labels the active resolveSync signature correctly', () => {
    const loader = ModuleLoader.fromInternal()
    if (loader === undefined) return

    const result = loader.version === 'v2'
      ? loader.resolveSync(import.meta.url, { specifier: 'node:path', attributes: {} })
      : loader.resolveSync('node:path', import.meta.url, {})

    expect(result.url).toBe('node:path')
  })
})
