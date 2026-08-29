/** Simplified Chinese dictionary (the key-set source of truth). */
export const zh = {
  'action.fork': '从这里创建带标记的分支',
  'action.pending': '正在创建带标记的分支',
  'marker': '已从此处分支',
  'error.partial': '已创建分支，但未能保存标记',
  'error.generic': '无法创建带标记的分支',
} satisfies Record<string, string>

/** Locale key set owned by this plugin. */
export type ForkProvenanceKey = keyof typeof zh

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    /** Exact-message fork action copy. */
    forkProvenance: ForkProvenanceKey
  }
}

/** English dictionary checked against the Chinese key set. */
export const en = {
  'action.fork': 'Fork here (tracked)',
  'action.pending': 'Creating tracked fork',
  'marker': 'Forked here',
  'error.partial': 'The branch was created, but its marker could not be saved',
  'error.generic': 'Could not create the tracked fork',
} satisfies Record<ForkProvenanceKey, string>
