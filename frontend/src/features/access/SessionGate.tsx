import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ChartNoAxesCombined, LockKeyhole, ShieldCheck } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { sendJson } from '@/lib/api'
import { updateSession, useSession, type Session } from './session'

function SignIn({ setup }: { setup: boolean }) {
  const cache = useQueryClient()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const auth = useMutation({
    mutationFn: () =>
      sendJson<Session>(
        setup ? '/api/auth/setup' : '/api/auth/login',
        setup ? { name, email, password } : { email, password },
      ),
    onSuccess: (session) => updateSession(cache, session),
  })
  return (
    <main className="access-page">
      <section className="panel access-card">
        <div className="access-brand">
          <span className="brand-icon">
            <ChartNoAxesCombined size={21} />
          </span>
          Commerce<span>IQ</span>
        </div>
        <h1>{setup ? 'Create your workspace account' : 'Sign in to CommerceIQ'}</h1>
        <p className="subtle">
          {setup
            ? 'Your first account manages the local workspace and can add analysts.'
            : 'Open your datasets, analysis, and saved reports.'}
        </p>
        <form
          className="access-form"
          onSubmit={(event) => {
            event.preventDefault()
            auth.mutate()
          }}
        >
          {setup && (
            <label className="form-field">
              Display name
              <input
                autoComplete="name"
                required
                maxLength={80}
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </label>
          )}
          <label className="form-field">
            Email
            <input
              type="email"
              autoComplete="username"
              required
              maxLength={254}
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </label>
          <label className="form-field">
            Password
            <input
              type="password"
              autoComplete={setup ? 'new-password' : 'current-password'}
              required
              minLength={setup ? 12 : 1}
              maxLength={128}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </label>
          {setup && <p className="subtle password-hint">Use at least 12 characters.</p>}
          {auth.isError && (
            <p className="upload-error" role="alert">
              {auth.error.message}
            </p>
          )}
          <Button variant="default" type="submit" disabled={auth.isPending}>
            <LockKeyhole size={16} />
            {auth.isPending ? 'Working…' : setup ? 'Create account' : 'Sign in'}
          </Button>
        </form>
      </section>
    </main>
  )
}

function DemoEntry() {
  const cache = useQueryClient()
  const demo = useMutation({
    mutationFn: () => sendJson<Session>('/api/auth/demo'),
    onSuccess: (session) => updateSession(cache, session),
  })
  return (
    <main className="access-page">
      <section className="panel access-card">
        <div className="access-brand">
          <span className="brand-icon">
            <ChartNoAxesCombined size={21} />
          </span>
          Commerce<span>IQ</span>
        </div>
        <h1>Explore the public demo</h1>
        <p className="subtle">
          Explore commerce dashboards, forecasts, and scenarios using historical, official, and
          clearly labeled simulated data. Your guest session lasts two hours.
        </p>
        <div className="access-form">
          {demo.isError && (
            <p className="upload-error" role="alert">
              {demo.error.message}
            </p>
          )}
          <Button type="button" onClick={() => demo.mutate()} disabled={demo.isPending}>
            <ShieldCheck size={16} />
            {demo.isPending ? 'Opening demo…' : 'Enter demo'}
          </Button>
        </div>
      </section>
    </main>
  )
}

export function SessionGate({ children }: { children: ReactNode }) {
  const cache = useQueryClient()
  const session = useSession()
  useEffect(() => {
    function expire() {
      updateSession(cache, {
        user: null,
        needs_setup: false,
      })
    }
    window.addEventListener('commerceiq-unauthorized', expire)
    return () => window.removeEventListener('commerceiq-unauthorized', expire)
  }, [cache])
  if (session.isPending || session.isError)
    return (
      <main className="access-page">
        <section className="panel access-card" role={session.isError ? 'alert' : 'status'}>
          <h1>{session.isError ? 'Workspace unavailable' : 'Opening CommerceIQ…'}</h1>
          {session.isError && (
            <>
              <p className="subtle">{session.error.message}</p>
              <Button onClick={() => session.refetch()}>Try again</Button>
            </>
          )}
        </section>
      </main>
    )
  return session.data.user ? (
    children
  ) : session.data.demo_available ? (
    <DemoEntry />
  ) : (
    <SignIn key={String(session.data.needs_setup)} setup={session.data.needs_setup} />
  )
}

export function WorkspaceAccounts() {
  const session = useSession()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [role, setRole] = useState<'admin' | 'analyst'>('analyst')
  const registration = useMutation({
    mutationFn: () => sendJson('/api/auth/users', { name, email, password, role }),
    onSuccess: () => {
      setName('')
      setEmail('')
      setPassword('')
    },
  })
  if (session.data?.user?.role !== 'admin') return null
  return (
    <section className="panel doc-panel account-panel">
      <span className="state-icon">
        <ShieldCheck size={21} />
      </span>
      <h2>Workspace accounts</h2>
      <p>Add an analyst for shared datasets or an administrator to manage the workspace.</p>
      <form
        className="access-form"
        onSubmit={(event) => {
          event.preventDefault()
          registration.mutate()
        }}
      >
        <div className="form-grid">
          <label className="form-field">
            Display name
            <input
              required
              maxLength={80}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          <label className="form-field">
            Email
            <input
              type="email"
              required
              maxLength={254}
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </label>
          <label className="form-field">
            Password
            <input
              type="password"
              required
              minLength={12}
              maxLength={128}
              autoComplete="new-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </label>
          <label className="form-field">
            Access role
            <select
              value={role}
              onChange={(event) => setRole(event.target.value === 'admin' ? 'admin' : 'analyst')}
            >
              <option value="analyst">Analyst</option>
              <option value="admin">Administrator</option>
            </select>
          </label>
        </div>
        {registration.isSuccess && (
          <p className="success-copy" role="status">
            Workspace account created.
          </p>
        )}
        {registration.isError && (
          <p className="upload-error" role="alert">
            {registration.error.message}
          </p>
        )}
        <Button type="submit" disabled={registration.isPending}>
          Add account
        </Button>
      </form>
    </section>
  )
}
