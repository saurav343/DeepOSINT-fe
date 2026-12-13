import { createRoot } from 'react-dom/client'
import { QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter } from 'react-router-dom'
import { Graph } from '../../src/features/future/Graph'
import { queryClient } from '../../src/services/api'
import '../../src/styles.css'

createRoot(document.getElementById('root')!).render(<BrowserRouter><QueryClientProvider client={queryClient}><Graph
  entities={[{ id: 'a', title: 'Fixture Alpha', type: 'Organization', depth: 0 }, { id: 'b', title: 'Fixture Beta', type: 'Website', depth: 1 }]}
  relationships={[{ id: 'edge', from: 'a', to: 'b', kind: 'references', sources: [{ id: 'source', label: 'Fixture reference', url: 'https://example.com/' }] }]} />
</QueryClientProvider></BrowserRouter>)
