import { Component, lazy, type ReactNode } from 'react'
import { Link, Navigate, Route, Routes, useParams } from 'react-router-dom'
import { Shell } from './Shell'
import { Home } from '../features/Home'
import { Login } from '../features/Auth'
import { Page } from '../shared/ui'

const Planner = lazy(() => import('../features/Planner').then(module => ({ default: module.Planner })))
const RunIndex = lazy(() => import('../features/Runs').then(module => ({ default: module.RunIndex })))
const RunDetail = lazy(() => import('../features/Runs').then(module => ({ default: module.RunDetail })))
const Monitor = lazy(() => import('../features/System').then(module => ({ default: module.Monitor })))
const SettingsPage = lazy(() => import('../features/System').then(module => ({ default: module.SettingsPage })))
const Conversation = lazy(() => import('../features/future/Workspace').then(module => ({ default: module.Conversation })))
const Conversations = lazy(() => import('../features/Conversations').then(module => ({ default: module.Conversations })))
const ConversationRoute = lazy(() => import('../features/Conversations').then(module => ({ default: module.ConversationRoute })))
const Projects = lazy(() => import('../features/future/Workspace').then(module => ({ default: module.Projects })))
const PlanDraft = lazy(() => import('../features/future/Workspace').then(module => ({ default: module.PlanDraft })))
const ImportWorkspace = lazy(() => import('../features/future/Workspace').then(module => ({ default: module.ImportWorkspace })))
const Discovery = lazy(() => import('../features/future/Workspace').then(module => ({ default: module.Discovery })))
const Graph = lazy(() => import('../features/future/Graph').then(module => ({ default: module.Graph })))
const EntityDetails = lazy(() => import('../features/future/Graph').then(module => ({ default: module.EntityDetails })))
const ExportOptions = lazy(() => import('../features/future/ExportOptions').then(module => ({ default: module.ExportOptions })))
const FutureAuth = lazy(() => import('../features/future/SettingsForms').then(module => ({ default: module.FutureAuth })))

class AppBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() {
    return this.state.failed ? <main className="page"><h1>Workspace error</h1><p>Reload the application to return to the workspace.</p><a href="/">Reload workspace</a></main> : this.props.children
  }
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function DatasetOrRunRoute() {
  const { datasetId } = useParams()
  if (datasetId && UUID_RE.test(datasetId)) return <RunDetail view="datasets" />
  return <Projects title="Datasets" />
}

export function App() {
  return <AppBoundary><Routes><Route element={<Shell />} >
    <Route index element={<Home />} />
    <Route path="planner" element={<Planner />} />
    <Route path="plans" element={<PlanDraft />} />
    <Route path="imports" element={<ImportWorkspace />} />
    <Route path="discovery" element={<Discovery />} />
    <Route path="chats" element={<Conversation />} />
    <Route path="conversations" element={<Conversations />} />
    <Route path="conversations/:conversationId" element={<ConversationRoute />} />
    <Route path="plans/:planId" element={<PlanDraft />} />
    <Route path="runs" element={<RunIndex />} />
    <Route path="runs/:runId" element={<RunDetail />} />
    <Route path="datasets" element={<Projects title="Datasets" />} />
    <Route path="datasets/:datasetId" element={<DatasetOrRunRoute />} />
    <Route path="exports" element={<ExportOptions />} />
    <Route path="exports/:runId" element={<RunDetail view="exports" />} />
    <Route path="monitor" element={<Monitor />} />
    <Route path="settings" element={<Navigate to="/settings/general" replace />} />
    <Route path="settings/:section" element={<SettingsPage />} />
    <Route path="projects/:projectId?" element={<Projects />} />
    <Route path="chats/:conversationId" element={<Conversation />} />
    <Route path="graphs/:graphId?" element={<Graph />} />
    <Route path="entities/:entityId" element={<EntityDetails />} />
    <Route path="login" element={<Login />} />
    {['register', 'forgot-password', 'reset-password'].map(path => <Route key={path} path={path} element={<FutureAuth recovery={path !== 'register'} />} />)}
    <Route path="*" element={<Page title="Page not found"><Link to="/">Return to workspace</Link></Page>} />
  </Route></Routes></AppBoundary>
}
