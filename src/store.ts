import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import type { Mine } from './data/types.ts'
import { appStorage } from './lib/storage.ts'
import { today } from './lib/util.ts'
import { BLANK_MINE, DEFAULT_ROLE_KEYWORDS } from './lib/views.ts'

// The user's own data: their fields per company, their status list, the role keywords they
// look for, and the theme.
// Researched facts are not stored here; they come from research/*.json. Where this is
// saved (a file on disk through the local server, or this browser) is decided by
// `appStorage`, which must be initialised before this module loads (see src/main.tsx).

export const DEFAULT_STATUSES = ['Watching', 'Applied', 'Screen', 'Interviewing', 'Offer', 'Rejected', 'Withdrawn', 'Not for me']

interface State {
  mine: Record<string, Mine>
  statuses: string[]
  theme: 'light' | 'dark'
  /** Words matched against job titles for "Roles for me". */
  roleKeywords: string[]
  setMine: (companyId: string, patch: Partial<Mine>) => void
  setStatuses: (statuses: string[]) => void
  setRoleKeywords: (keywords: string[]) => void
  toggleTheme: () => void
}

const prefersDark = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches

export const useStore = create<State>()(
  persist(
    (set) => ({
      mine: {},
      statuses: DEFAULT_STATUSES,
      theme: prefersDark() ? 'dark' : 'light',
      roleKeywords: DEFAULT_ROLE_KEYWORDS,
      setMine: (companyId, patch) =>
        set((s) => {
          const before = s.mine[companyId] ?? BLANK_MINE
          const next = { ...before, ...patch }
          if (patch.status !== undefined && patch.status !== before.status) next.statusChangedOn = patch.status ? today() : undefined
          return { mine: { ...s.mine, [companyId]: next } }
        }),
      setStatuses: (statuses) => set({ statuses }),
      setRoleKeywords: (roleKeywords) => set({ roleKeywords }),
      toggleTheme: () => set((s) => ({ theme: s.theme === 'dark' ? 'light' : 'dark' })),
    }),
    {
      name: 'company-tracker',
      version: 1,
      storage: createJSONStorage(() => appStorage),
      partialize: (s) => ({ mine: s.mine, statuses: s.statuses, theme: s.theme, roleKeywords: s.roleKeywords }),
    },
  ),
)

export const useMine = (companyId: string): Mine => useStore((s) => s.mine[companyId]) ?? BLANK_MINE
