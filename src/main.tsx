import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { StartupScreen } from './components/StartupScreen.tsx'
import { completeFirstRun, initStorage } from './lib/storage.ts'

const root = createRoot(document.getElementById('root')!)

// The app (and with it the store) is loaded only once storage is ready: the store reads
// its saved data as soon as it is created, so in file mode the file must be in hand first.
async function showApp() {
  const { default: App } = await import('./App.tsx')
  root.render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}

async function start() {
  const result = await initStorage()
  if (result.kind === 'ready') return showApp()
  root.render(
    <StrictMode>
      <StartupScreen
        result={result}
        onRetry={start}
        onChoose={async (choice) => {
          const ok = await completeFirstRun(choice)
          if (ok) await showApp()
          return ok
        }}
      />
    </StrictMode>,
  )
}

start()
