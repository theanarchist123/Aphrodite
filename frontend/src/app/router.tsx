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
const RoleAtlasPage = lazy(() =>
  import('@/routes/studio/RoleAtlasPage').then((m) => ({ default: m.RoleAtlasPage })),
)
const RecipeComposerPage = lazy(() =>
  import('@/routes/studio/RecipeComposerPage').then((m) => ({ default: m.RecipeComposerPage })),
)
const SettingsPage = lazy(() =>
  import('@/routes/studio/SettingsPage').then((m) => ({ default: m.SettingsPage })),
)
const SealCheckPage = lazy(() =>
  import('@/routes/public/SealCheckPage').then((m) => ({ default: m.SealCheckPage })),
)
const CharterPage = lazy(() =>
  import('@/routes/public/CharterPage').then((m) => ({ default: m.CharterPage })),
)
const InviteLandingPage = lazy(() =>
  import('@/routes/passage/InviteLandingPage').then((m) => ({ default: m.InviteLandingPage })),
)
const PassagePage = lazy(() =>
  import('@/routes/passage/PassagePage').then((m) => ({ default: m.PassagePage })),
)
const ProofRoomPage = lazy(() =>
  import('@/routes/passage/ProofRoomPage').then((m) => ({ default: m.ProofRoomPage })),
)
const LedgerPage = lazy(() =>
  import('@/routes/studio/LedgerPage').then((m) => ({ default: m.LedgerPage })),
)
const RiverPage = lazy(() =>
  import('@/routes/studio/RiverPage').then((m) => ({ default: m.RiverPage })),
)
const ClaimMapPage = lazy(() =>
  import('@/routes/studio/ClaimMapPage').then((m) => ({ default: m.ClaimMapPage })),
)
const ExhibitPage = lazy(() =>
  import('@/routes/studio/ExhibitPage').then((m) => ({ default: m.ExhibitPage })),
)
const PrompterPage = lazy(() =>
  import('@/routes/studio/PrompterPage').then((m) => ({ default: m.PrompterPage })),
)
const DoubtDeskPage = lazy(() =>
  import('@/routes/studio/DoubtDeskPage').then((m) => ({ default: m.DoubtDeskPage })),
)
const ChallengeRoomPage = lazy(() =>
  import('@/routes/passage/ChallengeRoomPage').then((m) => ({ default: m.ChallengeRoomPage })),
)
const DecisionRoomPage = lazy(() =>
  import('@/routes/studio/DecisionRoomPage').then((m) => ({ default: m.DecisionRoomPage })),
)
const OfferComposerPage = lazy(() =>
  import('@/routes/studio/OfferComposerPage').then((m) => ({ default: m.OfferComposerPage })),
)
const HandoverGatePage = lazy(() =>
  import('@/routes/studio/HandoverGatePage').then((m) => ({ default: m.HandoverGatePage })),
)
const OfferViewPage = lazy(() =>
  import('@/routes/passage/OfferViewPage').then((m) => ({ default: m.OfferViewPage })),
)
const YourDataPage = lazy(() =>
  import('@/routes/passage/YourDataPage').then((m) => ({ default: m.YourDataPage })),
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
    element: (
      <Suspense fallback={<RouteFallback />}>
        <SealCheckPage />
      </Suspense>
    ),
  },
  {
    path: '/charter/:workspace',
    element: (
      <Suspense fallback={<RouteFallback />}>
        <CharterPage />
      </Suspense>
    ),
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
        element: (
          <Suspense fallback={<RouteFallback />}>
            <RoleAtlasPage />
          </Suspense>
        ),
      },
      {
        path: 'roles/new',
        element: (
          <Suspense fallback={<RouteFallback />}>
            <RecipeComposerPage />
          </Suspense>
        ),
      },
      {
        path: 'roles/:id/recipe',
        element: (
          <Suspense fallback={<RouteFallback />}>
            <RecipeComposerPage />
          </Suspense>
        ),
      },
      {
        path: 'roles/:id',
        element: (
          <Suspense fallback={<RouteFallback />}>
            <RiverPage />
          </Suspense>
        ),
      },
      {
        path: 'cases/:id',
        element: (
          <Suspense fallback={<RouteFallback />}>
            <LedgerPage />
          </Suspense>
        ),
      },
      {
        path: 'cases/:id/claims',
        element: (
          <Suspense fallback={<RouteFallback />}>
            <ClaimMapPage />
          </Suspense>
        ),
      },
      {
        path: 'cases/:id/exhibits/:eid',
        element: (
          <Suspense fallback={<RouteFallback />}>
            <ExhibitPage />
          </Suspense>
        ),
      },
      {
        path: 'cases/:id/decide',
        element: (
          <Suspense fallback={<RouteFallback />}>
            <DecisionRoomPage />
          </Suspense>
        ),
      },
      {
        path: 'cases/:id/offer',
        element: (
          <Suspense fallback={<RouteFallback />}>
            <OfferComposerPage />
          </Suspense>
        ),
      },
      {
        path: 'cases/:id/day-one',
        element: (
          <Suspense fallback={<RouteFallback />}>
            <HandoverGatePage />
          </Suspense>
        ),
      },
      {
        path: 'interviews/:id',
        element: (
          <Suspense fallback={<RouteFallback />}>
            <PrompterPage />
          </Suspense>
        ),
      },
      {
        path: 'doubts',
        element: (
          <Suspense fallback={<RouteFallback />}>
            <DoubtDeskPage />
          </Suspense>
        ),
      },
      {
        path: 'insights',
        element: <PhaseStub title="Insights" detail="Insights suite activates in Phase P6." />,
      },
      {
        path: 'settings/*',
        element: (
          <Suspense fallback={<RouteFallback />}>
            <SettingsPage />
          </Suspense>
        ),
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
        element: (
          <Suspense fallback={<RouteFallback />}>
            <InviteLandingPage />
          </Suspense>
        ),
      },
      {
        path: 'journey',
        element: (
          <Suspense fallback={<RouteFallback />}>
            <PassagePage />
          </Suspense>
        ),
      },
      {
        path: 'room',
        element: (
          <Suspense fallback={<RouteFallback />}>
            <ProofRoomPage />
          </Suspense>
        ),
      },
      {
        path: 'doubt/:id',
        element: (
          <Suspense fallback={<RouteFallback />}>
            <ChallengeRoomPage />
          </Suspense>
        ),
      },
      {
        path: 'offer',
        element: (
          <Suspense fallback={<RouteFallback />}>
            <OfferViewPage />
          </Suspense>
        ),
      },
      {
        path: 'data',
        element: (
          <Suspense fallback={<RouteFallback />}>
            <YourDataPage />
          </Suspense>
        ),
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
