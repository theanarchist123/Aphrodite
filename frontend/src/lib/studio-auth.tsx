import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { fetchMe, signOutStudio } from '@/lib/studio-api'
import type { AuthMeResponse } from '@/lib/studio-types'
import { SAMPLE_WORKSPACE } from '@/mocks/master-fixtures'

const SAMPLE_KEY = 'aphrodite_sample_mode'

const SAMPLE_AUTH: AuthMeResponse = {
  user: { id: 'usr_sample', email: 'priya@northwind.dev', name: 'Priya Nair' },
  workspace: SAMPLE_WORKSPACE,
  role: 'owner',
}

interface StudioAuthContextValue {
  auth: AuthMeResponse | null
  sampleMode: boolean
  loading: boolean
  enterSampleMode: () => void
  exitSampleMode: () => Promise<void>
  completeSignIn: (me: AuthMeResponse) => void
  refreshAuth: () => Promise<void>
}

const StudioAuthContext = createContext<StudioAuthContextValue | null>(null)

export function StudioAuthProvider({ children }: { children: ReactNode }) {
  const [sampleMode, setSampleMode] = useState<boolean>(
    () => typeof window !== 'undefined' && window.localStorage.getItem(SAMPLE_KEY) === '1',
  )
  const [auth, setAuth] = useState<AuthMeResponse | null>(sampleMode ? SAMPLE_AUTH : null)
  const [loading, setLoading] = useState<boolean>(!sampleMode)

  async function refreshAuth() {
    if (sampleMode) {
      setAuth(SAMPLE_AUTH)
      setLoading(false)
      return
    }
    setLoading(true)
    try {
      const me = await fetchMe()
      setAuth(me)
    } catch {
      setAuth(null)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void refreshAuth()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sampleMode])

  function enterSampleMode() {
    window.localStorage.setItem(SAMPLE_KEY, '1')
    setSampleMode(true)
    setAuth(SAMPLE_AUTH)
    setLoading(false)
  }

  async function exitSampleMode() {
    window.localStorage.removeItem(SAMPLE_KEY)
    setSampleMode(false)
    setAuth(null)
    await signOutStudio().catch(() => undefined)
  }

  function completeSignIn(me: AuthMeResponse) {
    window.localStorage.removeItem(SAMPLE_KEY)
    setSampleMode(false)
    setAuth(me)
    setLoading(false)
  }

  return (
    <StudioAuthContext.Provider
      value={{
        auth,
        sampleMode,
        loading,
        enterSampleMode,
        exitSampleMode,
        completeSignIn,
        refreshAuth,
      }}
    >
      {children}
    </StudioAuthContext.Provider>
  )
}

export function useStudioAuth() {
  const ctx = useContext(StudioAuthContext)
  if (!ctx) throw new Error('useStudioAuth must be used inside StudioAuthProvider')
  return ctx
}
