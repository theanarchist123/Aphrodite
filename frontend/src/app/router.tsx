import { lazy, Suspense } from 'react'
import { createBrowserRouter } from 'react-router-dom'
import { Layout } from '@/app/Layout'
import { AnalyzePage } from '@/routes/analyze/AnalyzePage'

const ReportPage = lazy(() =>
  import('@/routes/report/ReportPage').then((m) => ({ default: m.ReportPage })),
)
const HistoryPage = lazy(() =>
  import('@/routes/history/HistoryPage').then((m) => ({ default: m.HistoryPage })),
)
const ObservatoryPage = lazy(() =>
  import('@/routes/observatory/ObservatoryPage').then((m) => ({ default: m.ObservatoryPage })),
)
const AboutPage = lazy(() =>
  import('@/routes/about/AboutPage').then((m) => ({ default: m.AboutPage })),
)
const NotFoundPage = lazy(() =>
  import('@/routes/notfound/NotFoundPage').then((m) => ({ default: m.NotFoundPage })),
)
const ComparePage = lazy(() =>
  import('@/routes/hiring/ComparePage').then((m) => ({ default: m.ComparePage })),
)
const HiringBoardPage = lazy(() =>
  import('@/routes/hiring/HiringBoardPage').then((m) => ({ default: m.HiringBoardPage })),
)
const NewCandidatePage = lazy(() =>
  import('@/routes/hiring/NewCandidatePage').then((m) => ({ default: m.NewCandidatePage })),
)
const CandidateCasePage = lazy(() =>
  import('@/routes/hiring/CandidateCasePage').then((m) => ({ default: m.CandidateCasePage })),
)
const AlertsPage = lazy(() =>
  import('@/routes/hiring/AlertsPage').then((m) => ({ default: m.AlertsPage })),
)
const HiringObservatoryPage = lazy(() =>
  import('@/routes/hiring/HiringObservatoryPage').then((m) => ({
    default: m.HiringObservatoryPage,
  })),
)

function RouteFallback() {
  return (
    <div className="aph-panel">
      <p className="note" style={{ margin: 0 }}>
        Loading view…
      </p>
    </div>
  )
}

export const router = createBrowserRouter([
  {
    path: '/',
    element: <Layout />,
    children: [
      { index: true, element: <AnalyzePage /> },
      {
        path: 'scan/:id',
        element: (
          <Suspense fallback={<RouteFallback />}>
            <ReportPage />
          </Suspense>
        ),
      },
      {
        path: 'history',
        element: (
          <Suspense fallback={<RouteFallback />}>
            <HistoryPage />
          </Suspense>
        ),
      },
      {
        path: 'observatory',
        element: (
          <Suspense fallback={<RouteFallback />}>
            <ObservatoryPage />
          </Suspense>
        ),
      },
      {
        path: 'about',
        element: (
          <Suspense fallback={<RouteFallback />}>
            <AboutPage />
          </Suspense>
        ),
      },
      {
        path: 'hiring',
        element: (
          <Suspense fallback={<RouteFallback />}>
            <HiringBoardPage />
          </Suspense>
        ),
      },
      {
        path: 'hiring/new',
        element: (
          <Suspense fallback={<RouteFallback />}>
            <NewCandidatePage />
          </Suspense>
        ),
      },
      {
        path: 'hiring/c/:id',
        element: (
          <Suspense fallback={<RouteFallback />}>
            <CandidateCasePage />
          </Suspense>
        ),
      },
      {
        path: 'hiring/alerts',
        element: (
          <Suspense fallback={<RouteFallback />}>
            <AlertsPage />
          </Suspense>
        ),
      },
      {
        path: 'hiring/observatory',
        element: (
          <Suspense fallback={<RouteFallback />}>
            <HiringObservatoryPage />
          </Suspense>
        ),
      },
      {
        path: 'hiring/compare',
        element: (
          <Suspense fallback={<RouteFallback />}>
            <ComparePage />
          </Suspense>
        ),
      },
      {
        path: 'hiring/c/:id/compare/:a/:b',
        element: (
          <Suspense fallback={<RouteFallback />}>
            <ComparePage />
          </Suspense>
        ),
      },
      {
        path: '*',
        element: (
          <Suspense fallback={<RouteFallback />}>
            <NotFoundPage />
          </Suspense>
        ),
      },
    ],
  },
])
