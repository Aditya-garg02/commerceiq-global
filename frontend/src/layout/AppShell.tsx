import { useQuery } from '@tanstack/react-query'
import {
  Bell,
  ChartSpline,
  BookOpen,
  ChartNoAxesCombined,
  ChevronRight,
  Database,
  FileChartColumn,
  LayoutDashboard,
  LogOut,
  Maximize,
  Minimize,
  MapPin,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Package,
  Search,
  Settings2,
  ShieldCheck,
  Sparkles,
  ShoppingCart,
  Store,
  Sun,
  Users,
  UserRoundSearch,
  CircleDollarSign,
  CalendarRange,
  Activity,
  Bot,
  SlidersHorizontal,
  Globe2,
  Workflow,
  ChartColumnIncreasing,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Modal } from '@/components/ui/dialog'
import { useEndSession, useSession } from '@/features/access/session'
import {
  DatasetDropdown,
  DatasetPicker,
  ProvenanceBadge,
  SourcePanel,
} from '@/features/datasets/Source'
import {
  activeDatasetId,
  datasetDestination,
  datasetNeutralRoutes,
  routeSources,
  selectionSearch,
  sourceRoutes,
  useActiveDataset,
} from '@/features/datasets/active'
import { prettyDate } from '@/lib/format'
import { request } from '@/lib/api'
import { useTheme } from '@/lib/theme'

const navigation = [
  {
    title: 'Overview',
    links: [
      { to: '/', label: 'Executive dashboard', icon: LayoutDashboard },
      { to: '/markets', label: 'Global intelligence', icon: Globe2 },
      { to: '/insights', label: 'Business insights', icon: Sparkles },
    ],
  },
  {
    title: 'Sales intelligence',
    links: [
      { to: '/sales/revenue', label: 'Revenue analytics', icon: ChartNoAxesCombined },
      { to: '/sales/products', label: 'Product analytics', icon: Package },
      { to: '/sales/geography', label: 'Geographic analytics', icon: MapPin },
      { to: '/sales/orders', label: 'Order analytics', icon: ShoppingCart },
      { to: '/sales/sellers', label: 'Seller performance', icon: Store },
      { to: '/international', label: 'International sales', icon: ChartColumnIncreasing },
    ],
  },
  {
    title: 'Customer intelligence',
    links: [
      { to: '/customers/overview', label: 'Customer overview', icon: Users },
      { to: '/customers/segments', label: 'RFM segmentation', icon: UserRoundSearch },
      { to: '/customers/value', label: 'Customer value', icon: CircleDollarSign },
      { to: '/customers/retention', label: 'Cohort retention', icon: CalendarRange },
      { to: '/customers/risk', label: 'Inactivity monitoring', icon: Activity },
    ],
  },
  {
    title: 'Advanced analytics',
    links: [
      { to: '/analytics', label: 'Analytics workspace', icon: Activity },
      { to: '/forecast', label: 'Sales forecasting', icon: ChartSpline },
    ],
  },
  {
    title: 'Intelligence tools',
    links: [
      { to: '/assistant', label: 'AI Business Assistant', icon: Bot },
      { to: '/scenarios', label: 'Scenario simulator', icon: SlidersHorizontal },
    ],
  },
  {
    title: 'Data workspace',
    links: [
      { to: '/datasets', label: 'Dataset manager', icon: Database },
      { to: '/quality', label: 'Data quality', icon: ShieldCheck },
      { to: '/lineage', label: 'Data lineage', icon: Workflow },
    ],
  },
  {
    title: 'Reporting',
    links: [{ to: '/reports', label: 'Report builder', icon: FileChartColumn }],
  },
  {
    title: 'System',
    links: [
      { to: '/settings', label: 'Settings', icon: Settings2 },
      { to: '/documentation', label: 'Documentation', icon: BookOpen },
    ],
  },
]
const destinations = navigation.flatMap(({ links }) => links)

function ThemeButton() {
  const { theme, setTheme } = useTheme()
  const light = theme === 'light'
  return (
    <Button
      size="icon"
      variant="ghost"
      aria-label={light ? 'Use dark theme' : 'Use light theme'}
      title={light ? 'Use dark theme' : 'Use light theme'}
      onClick={() => {
        setTheme(light ? 'dark' : 'light')
      }}
    >
      {light ? <Sun size={18} /> : <Moon size={18} />}
    </Button>
  )
}

export function AppShell() {
  const location = useLocation()
  const navigate = useNavigate()
  const title = destinations.find(({ to }) => to === location.pathname)?.label ?? 'Workspace'
  const isCommand = location.pathname === '/markets'
  const [collapsed, setCollapsed] = useState(
    () => localStorage.getItem('commerceiq.sidebar') === 'collapsed',
  )
  const [mobileOpen, setMobileOpen] = useState(false)
  const [closedGroups, setClosedGroups] = useState<string[]>([])
  const [dialog, setDialog] = useState<'search' | 'dataset' | 'events' | null>(null)
  const [search, setSearch] = useState('')
  const [profile, setProfile] = useState(false)
  const [commandNavigation, setCommandNavigation] = useState(false)
  const [commandFocus, setCommandFocus] = useState(false)
  const [reportingSlot, setReportingSlot] = useState<HTMLDivElement | null>(null)
  const ownsFullscreen = useRef(false)
  const searchInput = useRef<HTMLInputElement>(null)
  const dataset = useActiveDataset()
  const health = useQuery({
    queryKey: ['workspace-health'],
    queryFn: ({ signal }) => request<{ status: string }>('/api/health', signal),
    refetchInterval: 30_000,
    staleTime: 10_000,
  })
  const user = useSession().data?.user
  const endSession = useEndSession()
  const snapshot = dataset.data?.snapshot
  const activeId = activeDatasetId(location)
  const specialty = sourceRoutes.get(activeId)
  const dataThrough = dataset.data?.coverage?.end
  const navigationCollapsed = isCommand ? !commandNavigation : collapsed
  const visibleSections = navigation
    .map(({ title, links }) => ({
      title,
      links: links.filter(
        ({ to }) => !specialty || routeSources.has(to) || datasetNeutralRoutes.has(to),
      ),
    }))
    .filter(({ links }) => links.length)
  const matches = visibleSections
    .flatMap(({ links }) => links)
    .filter(({ label }) => label.toLowerCase().includes(search.trim().toLowerCase()))

  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setSearch('')
        setDialog('search')
      }
      if (event.key === 'Escape') {
        setMobileOpen(false)
        setProfile(false)
      }
    }
    document.addEventListener('keydown', shortcut)
    return () => document.removeEventListener('keydown', shortcut)
  }, [])

  useEffect(() => {
    function leaveNativeFullscreen() {
      if (ownsFullscreen.current && !document.fullscreenElement) {
        ownsFullscreen.current = false
        setCommandFocus(false)
      }
    }
    document.addEventListener('fullscreenchange', leaveNativeFullscreen)
    return () => document.removeEventListener('fullscreenchange', leaveNativeFullscreen)
  }, [])

  useEffect(() => {
    if (!isCommand) {
      setCommandFocus(false)
      if (ownsFullscreen.current && document.fullscreenElement)
        void document.exitFullscreen().catch(() => undefined)
      ownsFullscreen.current = false
    }
  }, [isCommand])

  useEffect(() => {
    if (!isCommand || !commandFocus || dialog) return
    function escapeFocus(event: KeyboardEvent) {
      if (event.key === 'Escape' && !ownsFullscreen.current && !event.defaultPrevented) {
        setCommandFocus(false)
      }
    }
    document.addEventListener('keydown', escapeFocus)
    return () => document.removeEventListener('keydown', escapeFocus)
  }, [isCommand, commandFocus, dialog])

  async function toggleCommandFocus() {
    if (commandFocus) {
      setCommandFocus(false)
      if (ownsFullscreen.current && document.fullscreenElement)
        await document.exitFullscreen().catch(() => undefined)
      ownsFullscreen.current = false
      return
    }
    setMobileOpen(false)
    setCommandFocus(true)
    if (!document.fullscreenEnabled || document.fullscreenElement) return
    ownsFullscreen.current = true
    try {
      await document.documentElement.requestFullscreen()
      if (!ownsFullscreen.current && document.fullscreenElement === document.documentElement)
        await document.exitFullscreen()
    } catch {
      ownsFullscreen.current = false
    }
  }

  function go(to: string) {
    setDialog(null)
    setMobileOpen(false)
    setProfile(false)
    navigate(destination(to))
  }

  function destination(to: string) {
    const targetSource = routeSources.get(to)
    return {
      pathname: to,
      search:
        targetSource && location.pathname !== to
          ? selectionSearch(targetSource)
          : specialty && datasetNeutralRoutes.has(to)
            ? selectionSearch(activeId)
            : location.search,
    }
  }

  function selectDataset(id: string) {
    setDialog(null)
    setMobileOpen(false)
    if (id !== activeId) navigate(datasetDestination(location.pathname, activeId, id))
  }

  function uploadDataset() {
    setDialog(null)
    navigate({ ...destination('/datasets'), hash: '#custom-upload' })
  }

  return (
    <div
      className={[
        'app-shell',
        !isCommand && collapsed && 'is-collapsed',
        isCommand && 'command-shell',
        isCommand && !commandNavigation && 'command-rail',
        isCommand && commandFocus && 'command-focus',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <a className="skip-link" href="#workspace">
        Skip to main content
      </a>
      {mobileOpen && (
        <button
          className="mobile-overlay"
          aria-label="Close navigation"
          onClick={() => setMobileOpen(false)}
        />
      )}
      <aside className={mobileOpen ? 'sidebar sidebar-open' : 'sidebar'} id="app-sidebar">
        <div className="brand-row">
          <Link
            to={destination(specialty ?? '/')}
            className="brand"
            onClick={() => setMobileOpen(false)}
            aria-label="CommerceIQ home"
          >
            <span className="brand-icon">
              <ChartNoAxesCombined size={21} strokeWidth={2.2} />
            </span>
            <span className="brand-wordmark">
              Commerce<span>IQ</span>
              <small>Obsidian Intelligence</small>
            </span>
          </Link>
        </div>
        <nav className="sidebar-nav" aria-label="Main navigation">
          {visibleSections.map(({ title: group, links }, index) => {
            const groupId = 'nav-group-' + index
            const expanded = !closedGroups.includes(group)
            return (
              <div className="nav-group" key={group}>
                <div className="nav-heading">
                  <button
                    type="button"
                    aria-expanded={expanded}
                    aria-controls={groupId}
                    onClick={() =>
                      setClosedGroups((previous) =>
                        expanded
                          ? [...previous, group]
                          : previous.filter((title) => title !== group),
                      )
                    }
                  >
                    {group} <ChevronRight size={12} />
                  </button>
                </div>
                <div className="nav-group-links" id={groupId} data-expanded={expanded}>
                  {links.map(({ to, label, icon: Icon }) => (
                    <NavLink
                      to={destination(to)}
                      end
                      key={to}
                      title={navigationCollapsed ? label : undefined}
                      aria-label={label}
                      onClick={() => setMobileOpen(false)}
                    >
                      <Icon size={17} strokeWidth={1.8} />
                      <span>{label}</span>
                    </NavLink>
                  ))}
                </div>
              </div>
            )
          })}
        </nav>
        <div className="sidebar-footer">
          <span className={snapshot ? 'connect-dot active-dot' : 'connect-dot'} />
          <span>
            {dataset.isError
              ? 'Connection unavailable'
              : snapshot
                ? 'Data through ' +
                  (dataset.data?.metadata.annual
                    ? dataset.data.coverage?.end.slice(0, 4)
                    : prettyDate(dataset.data?.coverage?.end ?? ''))
                : dataset.isPending
                  ? 'Checking data…'
                  : 'Awaiting import'}
          </span>
        </div>
      </aside>
      <div className="app-frame">
        <header className="topbar">
          <div className="topbar-left">
            <Button
              size="icon"
              variant="ghost"
              className="desktop-only"
              aria-label={navigationCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              aria-controls="app-sidebar"
              aria-expanded={!navigationCollapsed}
              title={navigationCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              onClick={() => {
                if (isCommand) setCommandNavigation(!commandNavigation)
                else {
                  localStorage.setItem('commerceiq.sidebar', collapsed ? 'expanded' : 'collapsed')
                  setCollapsed(!collapsed)
                }
              }}
            >
              {navigationCollapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
            </Button>
            <Button
              size="icon"
              variant="ghost"
              className="mobile-only"
              aria-label="Toggle navigation"
              aria-controls="app-sidebar"
              aria-expanded={mobileOpen}
              onClick={() => setMobileOpen(!mobileOpen)}
            >
              <Menu size={20} />
            </Button>
            {isCommand && (
              <Link
                to={destination('/markets')}
                className="command-brand"
                aria-label="CommerceIQ Global"
              >
                <span className="command-brand-mark">
                  <Globe2 size={17} aria-hidden="true" />
                </span>
                <span>
                  Commerce<strong>IQ</strong>
                  <small>Global</small>
                </span>
              </Link>
            )}
            <div className="breadcrumbs" aria-label="Current location">
              <span>Workspace</span>
              <ChevronRight size={13} />
              <strong>{title}</strong>
            </div>
          </div>
          {isCommand && (
            <div className="command-masthead">
              <span>Global e-commerce intelligence platform</span>
            </div>
          )}
          <DatasetDropdown
            active={activeId}
            current={dataset.data}
            onSelect={selectDataset}
            onBrowse={() => setDialog('dataset')}
            onUpload={user?.role === 'guest' ? undefined : uploadDataset}
          />
          <div className="topbar-actions">
            {isCommand && (
              <div className="command-scope">
                <div className="command-period-slot" ref={setReportingSlot} />
                <span className="command-freshness" title="Latest year in the imported dataset">
                  {dataThrough ? 'Through ' + dataThrough.slice(0, 4) : 'Coverage unavailable'}
                </span>
                {dataset.data && <ProvenanceBadge dataset={dataset.data} />}
              </div>
            )}
            <span
              className="workspace-health"
              data-connected={health.data?.status === 'ok' && !health.isError}
              role="status"
            >
              <i aria-hidden="true" />
              {health.isError
                ? 'API unavailable'
                : health.isPending
                  ? 'Checking API'
                  : 'API connected'}
            </span>
            {dataset.data && <SourcePanel key={dataset.data.id} dataset={dataset.data} />}
            <Button
              className="search-trigger"
              onClick={() => {
                setSearch('')
                setDialog('search')
              }}
              aria-label="Search workspace"
            >
              <Search size={16} />
              <span>Search workspace</span>
              <kbd>Ctrl K</kbd>
            </Button>
            <ThemeButton />
            {isCommand && (
              <>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Command center fullscreen"
                  title={commandFocus ? 'Exit fullscreen' : 'Enter fullscreen'}
                  aria-pressed={commandFocus}
                  onClick={() => void toggleCommandFocus()}
                >
                  {commandFocus ? <Minimize size={17} /> : <Maximize size={17} />}
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Command center settings"
                  title="Settings"
                  onClick={() => go('/settings')}
                >
                  <Settings2 size={17} />
                </Button>
              </>
            )}
            <Button
              size="icon"
              variant="ghost"
              aria-label="Notifications"
              title="Notifications"
              onClick={() => setDialog('events')}
            >
              <Bell size={17} />
            </Button>
            <div
              className="profile-wrap"
              onBlur={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget)) setProfile(false)
              }}
            >
              <button
                className="avatar"
                aria-label="Workspace profile"
                aria-expanded={profile}
                onClick={() => setProfile(!profile)}
              >
                {user?.name.slice(0, 1).toUpperCase() ?? 'A'}
              </button>
              {profile && (
                <div className="profile-menu">
                  <strong>{user?.name}</strong>
                  <span>
                    {user?.role === 'guest'
                      ? 'Public demo guest'
                      : (user?.role === 'admin' ? 'Workspace administrator' : 'Analyst') +
                        ' · ' +
                        (user?.email ?? '')}
                  </span>
                  <Button size="small" onClick={() => go('/settings')}>
                    <Settings2 size={15} /> Preferences
                  </Button>
                  <Button
                    size="small"
                    disabled={endSession.isPending}
                    onClick={() => endSession.mutate()}
                  >
                    <LogOut size={15} /> Sign out
                  </Button>
                  {endSession.isError && <p role="alert">{endSession.error.message}</p>}
                </div>
              )}
            </div>
          </div>
        </header>
        <main id="workspace" tabIndex={-1}>
          {specialty &&
          !datasetNeutralRoutes.has(location.pathname) &&
          location.pathname !== specialty ? (
            <Navigate replace to={destination(specialty)} />
          ) : (
            <Outlet context={reportingSlot} />
          )}
        </main>
      </div>
      <Modal
        open={dialog === 'search'}
        onOpenChange={(open) => {
          if (!open) setDialog(null)
        }}
        title="Search workspace"
        description="Jump to an available section."
        initialFocus={searchInput}
      >
        <form
          className="search-form"
          onSubmit={(event) => {
            event.preventDefault()
            if (matches[0]) go(matches[0].to)
          }}
        >
          <label className="search-input">
            <Search size={18} />
            <input
              ref={searchInput}
              type="search"
              aria-label="Find a page"
              placeholder="Find a page…"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>
          <div className="search-results">
            {matches.map(({ to, icon: Icon, label }) => (
              <button type="button" key={to} onClick={() => go(to)}>
                <Icon size={17} />
                {label}
              </button>
            ))}
            {!matches.length && <p className="subtle">No matching pages.</p>}
          </div>
        </form>
      </Modal>
      <DatasetPicker
        open={dialog === 'dataset'}
        active={activeId}
        onOpenChange={(open) => {
          if (!open) setDialog(null)
        }}
        onSelect={selectDataset}
        onUpload={user?.role === 'guest' ? undefined : uploadDataset}
      />
      <Modal
        open={dialog === 'events'}
        onOpenChange={(open) => {
          if (!open) setDialog(null)
        }}
        title="Notifications"
        description="Events from the local data workspace."
      >
        {snapshot ? (
          <div className="event-record">
            <ShieldCheck size={20} />
            <div>
              <strong>{dataset.data?.name} loaded</strong>
              <p>
                {prettyDate(snapshot.imported_at)} · {Object.keys(snapshot.profile.files).length}{' '}
                validated files
              </p>
            </div>
          </div>
        ) : (
          <p className="subtle">
            {dataset.isError ? 'The data connection is unavailable.' : 'No completed imports yet.'}
          </p>
        )}
      </Modal>
    </div>
  )
}
