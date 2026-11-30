import { lazy, Suspense } from 'react'
import { createBrowserRouter } from 'react-router-dom'
import { Layout } from '@/app/Layout'
import { PassageLayout } from '@/app/PassageLayout'
import { StudioLayout } from '@/app/StudioLayout'
import { Panel } from '@/components/ui/Panel'
import { AnalyzePage } from '@/routes/analyze/AnalyzePage'
import { LandingPage } from '@/routes/public/LandingPage'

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
const SignInPage = lazy(() =>
  import('@/routes/studio/SignInPage').then((m) => ({ default: m.SignInPage })),
)
const TodayPage = lazy(() =>
  import('@/routes/studio/TodayPage').then((m) => ({ default: m.TodayPage })),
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

function PhaseStub({ title, detail }: { title: string; detail: string }) {
  return (
    <div className="wrap py-8">
      <Panel title={title}>
        <p className="text-sm text-[var(--ink-2)]">{detail}</p>
      </Panel>
    </div>
  )
}

export const router = createBrowserRouter([
  // Public Root
  {
    path: '/',
    element: <LandingPage />,
  },
  {
    path: '/seal',
    element: <PhaseStub title="Seal Check" detail="Interactive Seal Check activates in Phase P1." />,
  },
  {
    path: '/charter/:workspace',
    element: <PhaseStub title="Hiring Charter" detail="Public Charter Scroll activates in Phase P1." />,
  },

  // Studio (Employer)
  {
    path: '/studio/signin',
    element: (
      <Suspense fallback={<RouteFallback />}>
        <SignInPage />
      </Suspense>
    ),
  },
  {
    path: '/studio',
    element: <StudioLayout />,
    children: [
      {
        index: true,
        element: (
          <Suspense fallback={<RouteFallback />}>
            <TodayPage />
          </Suspense>
        ),
      },
      {
        path: 'roles',
        element: <PhaseStub title="Role Atlas" detail="Loading Role Atlas in Phase P1." />,
      },
      {
        path: 'roles/new',
        element: <PhaseStub title="Recipe Composer" detail="Recipe Composer activates in Phase P1." />,
      },
      {
        path: 'roles/:id',
        element: <PhaseStub title="The River" detail="Pipeline River activates in Phase P3." />,
      },
      {
        path: 'cases/:id',
        element: <PhaseStub title="The Ledger" detail="Four Pillars Ledger activates in Phase P2." />,
      },
      {
        path: 'doubts',
        element: <PhaseStub title="Doubt Desk" detail="Doubt Desk activates in Phase P4." />,
      },
      {
        path: 'insights',
        element: <PhaseStub title="Insights" detail="Insights suite activates in Phase P6." />,
      },
      {
        path: 'settings/*',
        element: <PhaseStub title="Workspace Settings" detail="Settings & domain verification activate in Phase P1." />,
      },
    ],
  },

  // Passage (Candidate)
  {
    path: '/p/:token',
    element: <PassageLayout />,
    children: [
      {
        index: true,
        element: <PhaseStub title="Invite Landing" detail="Candidate invite seal activates in Phase P1." />,
      },
      {
        path: 'journey',
        element: <PhaseStub title="Passage" detail="Path of Pearls activates in Phase P2." />,
      },
    ],
  },

  // Detection Lab (/lab) + legacy aliases
  {
    path: '/lab',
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
    ],
  },

  // Existing direct routes kept accessible
  {
    path: '/analyze',
    element: <Layout />,
    children: [{ index: true, element: <AnalyzePage /> }],
  },
  {
    path: '/scan/:id',
    element: <Layout />,
    children: [
      {
        index: true,
        element: (
          <Suspense fallback={<RouteFallback />}>
            <ReportPage />
          </Suspense>
        ),
      },
    ],
  },
  {
    path: '/history',
    element: <Layout />,
    children: [
      {
        index: true,
        element: (
          <Suspense fallback={<RouteFallback />}>
            <HistoryPage />
          </Suspense>
        ),
      },
    ],
  },
  {
    path: '/observatory',
    element: <Layout />,
    children: [
      {
        index: true,
        element: (
          <Suspense fallback={<RouteFallback />}>
            <ObservatoryPage />
          </Suspense>
        ),
      },
    ],
  },
  {
    path: '/about',
    element: <Layout />,
    children: [
      {
        index: true,
        element: (
          <Suspense fallback={<RouteFallback />}>
            <AboutPage />
          </Suspense>
        ),
      },
    ],
  },
  {
    path: '/hiring',
    element: <Layout />,
    children: [
      {
        index: true,
        element: (
          <Suspense fallback={<RouteFallback />}>
            <HiringBoardPage />
          </Suspense>
        ),
      },
      {
        path: 'new',
        element: (
          <Suspense fallback={<RouteFallback />}>
            <NewCandidatePage />
          </Suspense>
        ),
      },
      {
        path: 'c/:id',
        element: (
          <Suspense fallback={<RouteFallback />}>
            <CandidateCasePage />
          </Suspense>
        ),
      },
      {
        path: 'alerts',
        element: (
          <Suspense fallback={<RouteFallback />}>
            <AlertsPage />
          </Suspense>
        ),
      },
      {
        path: 'observatory',
        element: (
          <Suspense fallback={<RouteFallback />}>
            <HiringObservatoryPage />
          </Suspense>
        ),
      },
      {
        path: 'compare',
        element: (
          <Suspense fallback={<RouteFallback />}>
            <ComparePage />
          </Suspense>
        ),
      },
      {
        path: 'c/:id/compare/:a/:b',
        element: (
          <Suspense fallback={<RouteFallback />}>
            <ComparePage />
          </Suspense>
        ),
      },
    ],
  },
  {
    path: '*',
    element: (
      <Suspense fallback={<RouteFallback />}>
        <NotFoundPage />
      </Suspense>
    ),
  },
])
