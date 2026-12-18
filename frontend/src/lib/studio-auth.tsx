import { ApiClientError } from '@/lib/api'
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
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
  connectionError: boolean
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

  const [connectionError, setConnectionError] = useState(false)
  const requestId = useRef(0)
  async function refreshAuth() {
    const request = ++requestId.current
    setConnectionError(false)
    if (sampleMode) {
      setAuth(SAMPLE_AUTH)
      setLoading(false)
      return
    }
    setLoading(true)
    try {
      const me = await fetchMe()
      if (request === requestId.current) setAuth(me)
    } catch (error) {
      if (request !== requestId.current) return
      if (error instanceof ApiClientError && error.status === 401) setAuth(null)
      else setConnectionError(true)
    } finally {
      if (request === requestId.current) setLoading(false)
    }
  }

  useEffect(() => {
    void refreshAuth()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sampleMode])

  function enterSampleMode() {
    requestId.current++
    setConnectionError(false)
    setLoading(false)
    window.localStorage.setItem(SAMPLE_KEY, '1')
    setSampleMode(true)
    setAuth(SAMPLE_AUTH)
  }

  async function exitSampleMode() {
    requestId.current++
    setConnectionError(false)
    setLoading(false)
    window.localStorage.removeItem(SAMPLE_KEY)
    setSampleMode(false)
    setAuth(null)
    await signOutStudio().catch(() => undefined)
  }

  function completeSignIn(me: AuthMeResponse) {
    requestId.current++
    setConnectionError(false)
    setLoading(false)
    window.localStorage.removeItem(SAMPLE_KEY)
    setSampleMode(false)
    setAuth(me)
  }

  return (
    <StudioAuthContext.Provider
      value={{
        auth,
        sampleMode,
        loading,
        connectionError,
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
