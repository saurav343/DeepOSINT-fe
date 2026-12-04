import { Component, type ReactNode } from 'react'
import { Link, Navigate, Route, Routes } from 'react-router-dom'
import { Shell } from './Shell'
import { Home } from '../features/Home'
import { Planner } from '../features/Planner'
import { RunDetail, RunIndex } from '../features/Runs'
import { Login } from '../features/Auth'
import { Monitor, SettingsPage } from '../features/System'
import { Empty, Page } from '../shared/ui'

function Unavailable({ title, reason }: { title: string; reason: string }) {
  return <Page title={title}><Empty title="Service unavailable"><p>{reason}</p><Link to="/">Return to workspace</Link></Empty></Page>
}

class AppBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() {
    return this.state.failed ? <main className="page"><h1>Workspace error</h1><p>Reload the application to return to the workspace.</p><a href="/">Reload workspace</a></main> : this.props.children
  }
}

export function App() {
  return <AppBoundary><Routes><Route element={<Shell />}>
    <Route index element={<Home />} />
    <Route path="planner" element={<Planner />} />
    <Route path="plans/:planId" element={<Unavailable title="Crawl plan" reason="Saved AI crawl plans require the planning service." />} />
    <Route path="runs" element={<RunIndex />} />
    <Route path="runs/:runId" element={<RunDetail />} />
    <Route path="datasets" element={<RunIndex view="datasets" />} />
    <Route path="datasets/:datasetId" element={<RunDetail view="datasets" />} />
    <Route path="exports" element={<RunIndex view="exports" />} />
    <Route path="exports/:runId" element={<RunDetail view="exports" />} />
    <Route path="monitor" element={<Monitor />} />
    <Route path="settings" element={<Navigate to="/settings/general" replace />} />
    <Route path="settings/:section" element={<SettingsPage />} />
    <Route path="projects/:projectId?" element={<Unavailable title="Projects" reason="Project storage is unavailable. Use Runs & Activity to browse existing crawl jobs." />} />
    <Route path="chats/:conversationId" element={<Unavailable title="Conversation" reason="Server-backed conversations and follow-ups require the conversation service." />} />
    <Route path="graphs/:graphId?" element={<Unavailable title="Entity Graph" reason="Evidence-backed relationships require the semantic graph service." />} />
    <Route path="entities/:entityId" element={<Unavailable title="Entity details" reason="Entity profiles require the entity service." />} />
    <Route path="login" element={<Login />} />
    {['register', 'forgot-password', 'reset-password'].map(path => <Route key={path} path={path} element={<Unavailable title="Account management" reason="Contact your DeepOSINT administrator for operator access and password changes." />} />)}
    <Route path="*" element={<Page title="Page not found"><Link to="/">Return to workspace</Link></Page>} />
  </Route></Routes></AppBoundary>
}
