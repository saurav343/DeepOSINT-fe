import { Suspense, useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { Activity, Bell, ChevronDown, ChevronsLeft, ChevronsRight, CircleHelp, Clock3, Download, Folder, House, Layers, Menu, MessageSquare, Network, Plus, Settings, Table2, UserRound, X } from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { api, ApiError, payload, session } from '../services/api'
import { useSession } from '../services/capabilities'
import { conversationApi } from '../services/conversationApi'
import { ErrorMessage, Modal } from '../shared/ui'

const navigation = [
  ['/', 'Home', House], ['/projects', 'Projects', Folder], ['/datasets', 'Data Explorer', Table2],
  ['/graphs', 'Entity Graph', Network], ['/exports', 'Reports & Exports', Download],
] as const

export function Shell() {
  const [collapsed, collapse] = useState(false)
  const [mobile, openMobile] = useState(false)
  const mobileTrigger = useRef<HTMLButtonElement>(null)
  const mobileDismiss = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!mobile) return
    mobileDismiss.current?.focus()
    const screen = window.matchMedia('(min-width: 901px)')
    const resize = () => { if (screen.matches) openMobile(false) }
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        openMobile(false)
        requestAnimationFrame(() => mobileTrigger.current?.focus())
      }
    }
    screen.addEventListener('change', resize)
    window.addEventListener('keydown', escape)
    return () => {
      screen.removeEventListener('change', resize)
      window.removeEventListener('keydown', escape)
    }
  }, [mobile])
  const [recent, showRecent] = useState(true)
  const [dialog, open] = useState<'engine' | 'help' | 'notifications' | 'account'>()
  const [logoutError, setLogoutError] = useState<unknown>()
  const [logoutPending, setLogoutPending] = useState(false)
  const signedIn = useSession()
  const navigate = useNavigate()
  const location = useLocation()
  const health = useQuery({
    queryKey: ['health', signedIn], refetchInterval: 30_000,
    queryFn: async ({ signal }) => payload(await api.GET('/api/v1/health', { signal })),
  })
  const recentConversations = useQuery({
    queryKey: ['conversations', 0],
    enabled: signedIn,
    refetchInterval: 20_000,
    queryFn: () => conversationApi.list(),
  })
  const gatewayStatus = health.isPending ? 'Connecting' : health.error instanceof ApiError && health.error.status === 401
    ? 'Sign in required' : health.error instanceof ApiError && health.error.status === 404
    ? 'Not configured' : health.isError ? 'Unavailable' : health.data?.status === 'ready'
    ? Object.values(health.data.providers ?? {}).includes('degraded') ? 'Degraded' : 'Ready' : 'Unavailable'
  const close = () => { open(undefined); setLogoutError(undefined) }

  function closeMobile() {
    openMobile(false)
    requestAnimationFrame(() => mobileTrigger.current?.focus())
  }

  async function signOut() {
    setLogoutPending(true)
    try {
      await api.POST('/api/v1/auth/logout')
      session.set()
      close()
      navigate('/')
    } catch (error) { setLogoutError(error) }
    finally { setLogoutPending(false) }
  }

  return <div className={'shell' + (collapsed ? ' compact' : '')}>
    <a className="skip" href="#main" tabIndex={mobile ? -1 : undefined}>Skip to workspace</a>
    {mobile && <button className="scrim" aria-label="Close navigation" tabIndex={-1} onClick={closeMobile} />}
    <aside className={'sidebar' + (mobile ? ' mobile-open' : '')} aria-label="Workspace">
      <div className="brand-row">
        <Link to="/" className="brand" aria-label="DataMine AI home" onClick={() => openMobile(false)}><Layers aria-hidden="true" />
          <span><strong>DataMine AI</strong><small>AI Web Intelligence Platform</small></span></Link>
        <button type="button" className="icon-button collapse" aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} aria-expanded={!collapsed} onClick={() => collapse(!collapsed)}>{collapsed ? <ChevronsRight /> : <ChevronsLeft />}</button>
        <button type="button" ref={mobileDismiss} className="icon-button mobile-close" aria-label="Close sidebar" onClick={closeMobile}><X /></button>
      </div>
      <button className="side-button new-chat" title="New Chat" onClick={() => { navigate('/conversations'); openMobile(false) }}><Plus aria-hidden="true" /><span>New Chat</span></button>
      <nav className="primary-nav" aria-label="Main navigation">
        {navigation.map(([path, title, Icon]) => <NavLink key={path} to={path} end={path === '/'} title={title} className="side-button" onClick={() => openMobile(false)}><Icon aria-hidden="true" /><span>{title}</span></NavLink>)}
      </nav>
      <section className="recent">
        <button className="side-button" title="Recent Chats" aria-expanded={recent} aria-controls="recent-chats" onClick={() => showRecent(!recent)}><Clock3 aria-hidden="true" /><span>Recent Chats</span><ChevronDown className={recent ? 'turn' : ''} aria-hidden="true" /></button>
        {recent && (signedIn && recentConversations.data?.items?.length
          ? <ul id="recent-chats" className="record-list">{recentConversations.data.items.slice(0, 4).map(chat => <li key={chat.id}>
              <NavLink to={`/conversations/${chat.id}`} className="side-button" onClick={() => openMobile(false)}>
                <MessageSquare aria-hidden="true" /><span>{chat.title}</span>
              </NavLink>
            </li>)}</ul>
          : <p id="recent-chats"><MessageSquare aria-hidden="true" /> {signedIn ? 'No saved conversations.' : 'Chat history is unavailable.'}</p>)}
      </section>
      <nav className="secondary-nav" aria-label="Workspace tools">
        <NavLink to="/runs" className="side-button" title="Runs & Activity" onClick={() => openMobile(false)}><Activity aria-hidden="true" /><span>Runs & Activity</span></NavLink>
        <NavLink to="/discovery" className="side-button" title="Discovery" onClick={() => openMobile(false)}><Layers aria-hidden="true" /><span>Discovery</span></NavLink>
        <NavLink to="/imports" className="side-button" title="Bulk Import" onClick={() => openMobile(false)}><Table2 aria-hidden="true" /><span>Bulk Import</span></NavLink>
        <NavLink to="/monitor" className="side-button" title="Engine Monitor" onClick={() => openMobile(false)}><Activity aria-hidden="true" /><span>Engine Monitor</span></NavLink>
        <NavLink to="/settings/general" className="side-button" title="Settings" onClick={() => openMobile(false)}><Settings aria-hidden="true" /><span>Settings</span></NavLink>
      </nav>
    </aside>
    <div className="workspace" inert={mobile}>
      <header className="topbar">
        <button ref={mobileTrigger} className="icon-button mobile-menu" type="button" aria-expanded={mobile} aria-label="Open sidebar" onClick={() => openMobile(true)}><Menu /></button>
        <div className="header-actions">
          <button className="engine-button" onClick={() => open('engine')}><span className={'status-dot ' + gatewayStatus.toLowerCase()} aria-hidden="true" /><span className="engine-label">Engine: {gatewayStatus}</span><ChevronDown aria-hidden="true" /></button>
          <button className="icon-button" aria-label="Help" onClick={() => open('help')}><CircleHelp /></button>
          <button className="icon-button" aria-label="Notifications" onClick={() => open('notifications')}><Bell /></button>
          <button className="icon-button avatar" aria-label="Account" onClick={() => open('account')}><UserRound /></button>
        </div>
      </header>
      <main id="main" tabIndex={-1} className={location.pathname === '/' ? 'home-main' : ''}><Suspense fallback={<p className="page" role="status">Loading workspace…</p>}><Outlet /></Suspense></main>
    </div>
    {dialog && <Modal title={{engine:'Engine connection',help:'Workspace help',notifications:'Notifications',account:'Account'}[dialog]} onClose={close}>
      {dialog === 'engine' && <><p role="status">Engine: {gatewayStatus}</p><ErrorMessage error={health.error instanceof ApiError && health.error.status === 401 ? null : health.error} /><div className="action-row"><button className="outline" onClick={() => void health.refetch()} disabled={health.isFetching}>Check again</button><Link to="/monitor" onClick={close}>Open Engine Monitor</Link></div></>}
      {dialog === 'help' && <><p>Attach authorized URLs and open the manual crawl planner to review scope and settings before you create a run.</p><p>Natural-language planning, file imports and discovery require their respective services.</p><Link to="/runs" onClick={close}>View Runs & Activity</Link></>}
      {dialog === 'notifications' && <><p>The notification service is unavailable.</p><Link to="/settings/notifications" onClick={close}>Notification preferences</Link></>}
      {dialog === 'account' && (signedIn ? <><p>Signed in as an operator.</p><ErrorMessage error={logoutError} /><button className="outline" disabled={logoutPending} onClick={() => void signOut()}>Sign out</button></> : <><p>Sign in to connect to the DeepOSINT gateway.</p><Link className="primary" to="/login" state={{ from: location.pathname }} onClick={close}>Operator sign in</Link></>)}
    </Modal>}
  </div>
}
