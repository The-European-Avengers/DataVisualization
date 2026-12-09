import { Suspense, lazy } from 'react'
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AppShell } from './components/AppShell'
import { DataProvider } from './data/DataContext'
import { PlaybackProvider } from './state/playback'
import { ChartPage } from './pages/ChartPage'

// three.js is ~1.8 MB of the bundle and only two views need it — the globe and
// the landscape — so both are split out and fetched on demand. The story is
// split for its own sake: it is a long essay nobody pays for until they open
// it.
const Home = lazy(() => import('./pages/Home').then((m) => ({ default: m.Home })))
const Story = lazy(() => import('./pages/Story').then((m) => ({ default: m.Story })))
const Landscape = lazy(() =>
  import('./pages/Landscape').then((m) => ({ default: m.Landscape })),
)

export default function App() {
  return (
    // Hash routing: GitHub Pages serves no SPA rewrite, so a deep link such as
    // /chart/heatmap would 404 on reload without it.
    <HashRouter>
      <DataProvider>
        {/*
          The playhead lives above the router: it is shared by the globe and
          every chart, and it must survive a jump between them so the year a
          reader left on is the year they arrive at.
        */}
        <PlaybackProvider>
          <Routes>
            <Route element={<AppShell />}>
              <Route
                index
                element={
                  <Suspense fallback={<p className="load-state">Loading the globe…</p>}>
                    <Home />
                  </Suspense>
                }
              />
              <Route path="chart/:slug" element={<ChartPage />} />
              <Route
                path="story"
                element={
                  <Suspense fallback={<p className="load-state">Loading the story…</p>}>
                    <Story />
                  </Suspense>
                }
              />
              <Route
                path="landscape"
                element={
                  <Suspense fallback={<p className="load-state">Loading the landscape…</p>}>
                    <Landscape />
                  </Suspense>
                }
              />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
        </PlaybackProvider>
      </DataProvider>
    </HashRouter>
  )
}
