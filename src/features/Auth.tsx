import { useState } from 'react'
import { LockKeyhole } from 'lucide-react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { api, payload, session } from '../services/api'
import { useSession } from '../services/capabilities'
import { Empty, ErrorMessage, Page } from '../shared/ui'
import type { ReactNode } from 'react'

export function RequireOperator({ children }: { children: ReactNode }) {
  const active = useSession()
  const { pathname } = useLocation()
  if (active) return children
  return <Empty title="Operator sign-in required"><p>Connect to the DeepOSINT gateway to access this workspace.</p><Link className="primary" to="/login" state={{ from: pathname }}>Operator sign in</Link></Empty>
}

export function Login() {
  const navigate = useNavigate()
  const location = useLocation()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<unknown>()
  return <Page title="Operator sign in" intro="Sign in with the password configured by your DeepOSINT administrator.">
    <form className="form-stack panel login" onSubmit={async event => {
      event.preventDefault()
      if (pending) return
      const form = event.currentTarget
      const password = String(new FormData(form).get('password') ?? '')
      setPending(true)
      setError(undefined)
      try {
        const data = payload(await api.POST('/api/v1/auth/login', { body: { password } }))
        if (!data.access_token || !Number.isFinite(data.expires_in) || data.expires_in <= 0) throw new Error('The gateway returned an invalid session.')
        session.set(data.access_token, data.expires_in)
        const from: unknown = location.state?.from
        navigate(typeof from === 'string' && /^\/(?!\/)/.test(from) ? from : '/', { replace: true })
      } catch (failure) { setError(failure) }
      finally { form.reset(); setPending(false) }
    }}>
      <LockKeyhole className="brand-icon" aria-hidden="true" />
      <label>Operator password<input type="password" name="password" autoComplete="current-password" maxLength={256} required /></label>
      <ErrorMessage error={error} /><button className="primary" disabled={pending}>{pending ? 'Signing in…' : 'Sign in'}</button>
    </form>
  </Page>
}
