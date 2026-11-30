const tabHashes = {
  dashboard: '#dashboard',
  stocks: '#actions',
  scpi: '#scpi',
  simulation: '#simulation',
  editor: '#settings',
} as const;

export type AppTab = keyof typeof tabHashes;

export function tabFromHash(hash: string): AppTab {
  return (Object.keys(tabHashes) as AppTab[]).find(tab => tabHashes[tab] === hash) ?? 'dashboard';
}

export function hashForTab(tab: AppTab): string {
  return tabHashes[tab];
}
