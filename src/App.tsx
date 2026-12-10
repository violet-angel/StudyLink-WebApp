import { Routes, Route, Navigate, useLocation, Link } from 'react-router-dom';
import { useState, useEffect, type ReactNode } from 'react';
import Sidebar from './components/Sidebar';
import NotificationUnreadCount from './components/NotificationUnreadCount';
import Header from './components/Header';
import Login from './pages/Login';
import ForgotPassword from './pages/ForgotPassword';
import ResetPassword from './pages/ResetPassword';
import SignUp from './pages/SignUp';
import Home from './pages/Home';
import Dashboard from './pages/Dashboard';
import Notifications from './pages/Notifications';
import GroupAdminDashboard from './pages/GroupAdminDashboard';
import SystemAdminDashboard from './pages/SystemAdminDashboard';
import DiscoverClassmates from './pages/DiscoverClassmates';
import GroupChat from './pages/GroupChat';
import Courses from './pages/Courses';
import './styles/LearningHubDesign.css';
import './styles/StudyGroupsDesign.css';
import './styles/GroupDetailDesign.css';
import CourseDetail from './pages/CourseDetail';
import AdminAcademic from './pages/AdminAcademic';
import StudyGroups from './pages/StudyGroups';
import Schools from './pages/Schools';
import Sessions from './pages/Sessions';
import Profile from './pages/Profile';
import StudentComplaints from './pages/StudentComplaints';
import GroupDetail from './pages/GroupDetail';
import Resources from './pages/Resources';
import Library from './pages/Library';
import LearningHub from './pages/LearningHub';
import ResourceDetail from './pages/ResourceDetail';
import About from './pages/About';
import Contact from './pages/Contact';
import StudyLinkAI from './pages/StudyLinkAI';
import './App.css';
import './styles/PasswordVisibility.css';
import './workspace.css';
import './styles/CoursesDesign.css';
import './styles/SessionsDesign.css';
import './styles/DirectMessagesDesign.css';
import './styles/DiscoverClassmatesDesign.css';
import './styles/GlobalButtonEffects.css';
import './styles/SidebarDesign.css';
import './styles/MobileNavigationDesign.css';
import './styles/MobileLayoutPolish.css';
import { clearStoredAuth, getStoredUser } from './lib/session';
import DirectMessages from './pages/DirectMessages';


type ProtectedRouteProps = {
  children: ReactNode;
};

function ProtectedRoute({ children }: ProtectedRouteProps) {
  return getStoredUser() ? <>{children}</> : <Navigate to="/login" replace />;
}

function AdminRoute({ children }: ProtectedRouteProps) {
  const user = getStoredUser();

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (user.role !== 'admin') {
    return <Navigate to="/dashboard" replace />;
  }

  return <>{children}</>;
}

function getMobilePageTitle(pathname: string) {
  if (pathname.startsWith('/courses/')) return 'Course Hub';
  if (pathname.startsWith('/groups/')) return 'Study Groups';
  if (pathname.startsWith('/notifications')) return 'Notifications';
  if (pathname.startsWith('/admin/academic')) return 'Academic Management';
  if (pathname.startsWith('/admin')) return 'System Admin';
  if (pathname.startsWith('/group-admin')) return 'Group Admin';
  if (pathname.startsWith('/discover-classmates')) return 'Discover Classmates';
  if (pathname.startsWith('/messages')) return 'Messages';
  if (pathname.startsWith('/dashboard')) return 'Dashboard';
  if (pathname.startsWith('/schools')) return 'Schools';
  if (pathname.startsWith('/courses')) return 'Courses';
  if (pathname.startsWith('/sessions')) return 'Sessions';
  if (pathname.startsWith('/learning')) return 'Learning Hub';
  if (pathname.startsWith('/resources')) return 'Learning Hub';
  if (pathname.startsWith('/library')) return 'Learning Hub';
  if (pathname.startsWith('/complaints')) return 'Complaints & Support';
  if (pathname.startsWith('/profile')) return 'Profile';
  if (pathname.startsWith('/ask-ai')) return 'StudyLink AI';
  return 'StudyLink';
}

function App() {
  const location = useLocation();
  const [isAuthenticated, setIsAuthenticated] = useState(() => !!getStoredUser());
  const [isMobile, setIsMobile] = useState(() => typeof window !== 'undefined' ? window.innerWidth <= 1080 : false);
  const [isDesktopSidebarVisible, setIsDesktopSidebarVisible] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    setIsAuthenticated(!!getStoredUser());
  }, [location.pathname]);

  useEffect(() => {
    const handleResize = () => {
      setIsMobile(window.innerWidth <= 1080);
    };

    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    if (isMobile) {
      setIsDesktopSidebarVisible(true);
    }
  }, [isMobile]);

  const mobileNavLinks = [
  { label: 'Schools', path: '/schools', icon: '🏫' },
  { label: 'Courses', path: '/courses', icon: '📘' },
  { label: 'Learning', path: '/learning?view=library', icon: '📚' },
  { label: 'AI', path: '/ask-ai', icon: '✦' },
];

const moreNavLinks = [
  { label: 'Discover Classmates', path: '/discover-classmates', icon: '👥' },
  { label: 'Study Groups', path: '/groups', icon: '👥' },
  { label: 'Sessions', path: '/sessions', icon: '🗓️' },
  { label: 'Dashboard', path: '/dashboard', icon: '▣' },
  { label: 'Group Admin Dashboard', path: '/group-admin', icon: '⚙️' },
  { label: 'Profile', path: '/profile', icon: '👤' },
  { label: 'Notifications', path: '/notifications', icon: '🔔' },
  ...(getStoredUser()?.role === 'student'
  ? [{ label: 'Complaints & Support', path: '/complaints', icon: '🛟' }]
  : []),
  ...(getStoredUser()?.role === 'admin'
    ? [
        { label: 'Academic Admin', path: '/admin/academic', icon: '⚙️' },
        { label: 'System Admin', path: '/admin', icon: '🛡️' }
      ]
    : []),
];

  const showDesktopSidebar = isAuthenticated && !isMobile && isDesktopSidebarVisible;
  const currentUser = getStoredUser();
  const handleMobileLogout = () => {
    clearStoredAuth();
    setMobileMenuOpen(false);
    window.location.assign('/');
  };
  const defaultDashboard =
    currentUser?.role === 'admin'
      ? '/admin'
      : '/dashboard';

  return (
    <div className={`app-shell ${isAuthenticated ? 'authenticated-shell' : 'public-shell'}`}>
      {!isAuthenticated ? <Header /> : null}
      {showDesktopSidebar ? <Sidebar /> : null}
      {isAuthenticated && isMobile ? (
      <div className="mobile-sticky-wrapper">
        <div className="mobile-auth-header">
            <div>
              <p className="mobile-auth-kicker">StudyLink Workspace</p>
              <strong>{getMobilePageTitle(location.pathname)}</strong>
            </div>
            <Link to="/profile" className="mobile-auth-profile-link">
              {currentUser?.name ? currentUser.name.split(' ')[0] : 'Profile'}
            </Link>
          </div>
          <div className="mobile-auth-nav">
          <nav className="mobile-auth-nav-links" aria-label="Mobile navigation">
            {mobileNavLinks.map(link => (
              <Link
                key={link.path}
                to={link.path}
                onClick={() => setMobileMenuOpen(false)}
                className={`mobile-auth-nav-link ${
                  location.pathname === link.path.split('?')[0] ||
                  (link.path === '/learning?view=library' &&
                    location.pathname === '/learning')
                    ? 'active'
                    : ''
                }`}
              >
                <span className="mobile-auth-nav-icon">{link.icon}</span>
                <span className="mobile-auth-nav-label">{link.label}</span>
              </Link>
            ))}

            <button
              type="button"
              className={`mobile-auth-nav-link mobile-more-button ${
                mobileMenuOpen ||
                moreNavLinks.some(link => location.pathname === link.path)
                  ? 'active'
                  : ''
              }`}
              onClick={() => setMobileMenuOpen(open => !open)}
              aria-expanded={mobileMenuOpen}
              aria-controls="mobile-more-menu"
            >
              <span className="mobile-auth-nav-icon">
                {mobileMenuOpen ? '✕' : '☰'}
              </span>
              <span className="mobile-auth-nav-label">
                More
              </span>
            </button>
          </nav>

          {mobileMenuOpen && (
            <nav
              id="mobile-more-menu"
              className="mobile-more-menu"
              aria-label="More workspace pages"
            >
              {moreNavLinks.map(link => (
                <Link
                  key={link.path}
                  to={link.path}
                  className={`mobile-more-link ${
                    location.pathname === link.path ? 'active' : ''
                  }`}
                  onClick={() => setMobileMenuOpen(false)}
                >
                  <span aria-hidden="true">{link.icon}</span>
                  <span>{link.label}</span>
                  {link.path === '/notifications' && (
                    <NotificationUnreadCount />
                  )}
                
                </Link>
              ))}
              

              <button
                type="button"
                className="mobile-more-link mobile-logout-button"
                onClick={handleMobileLogout}
              >
                <span aria-hidden="true">🚪</span>
                <span>Logout</span>
              </button>
            </nav>

          )}
                </div>
        </div>
      ) : null}
      <main className={isAuthenticated ? `app-content ${showDesktopSidebar ? '' : 'app-content-wide'}`.trim() : 'app-content public-content'}>
        {isAuthenticated && !isMobile && !isDesktopSidebarVisible ? (
          <button
            type="button"
            className="sidebar-reopen"
            onClick={() => setIsDesktopSidebarVisible(true)}
            aria-label="Open sidebar"
            title="Open sidebar"
          >
            <span aria-hidden="true">{'\u2630'}</span>
          </button>
        ) : null}
        <Routes>
          <Route path="/" element={isAuthenticated ? <Navigate to={defaultDashboard} replace /> : <Home />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/login" element={isAuthenticated ? <Navigate to={defaultDashboard} replace /> : <Login onAuthSuccess={() => setIsAuthenticated(true)} />} />
          <Route path="/signup" element={isAuthenticated ? <Navigate to={defaultDashboard} replace /> : <SignUp onAuthSuccess={() => setIsAuthenticated(true)} />} />

          <Route path="/about" element={<About />} />
          <Route path="/contact" element={<Contact />} />

          <Route path="/groups/:id/chat" element={<ProtectedRoute><GroupChat /></ProtectedRoute>} />
          <Route
            path="/notifications"
            element={
              <ProtectedRoute>
                <Notifications />
              </ProtectedRoute>
            }
          />
          <Route path="/dashboard" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
          <Route
            path="/admin"
            element={
              <AdminRoute>
                <SystemAdminDashboard />
              </AdminRoute>
            }
          />
          <Route
            path="/group-admin"
            element={
              <ProtectedRoute>
                <GroupAdminDashboard />
              </ProtectedRoute>
            }
          />
          <Route path="/discover-classmates" element={ <ProtectedRoute> <DiscoverClassmates /></ProtectedRoute> }/>
          
          <Route path="/messages/:studentId" element={<ProtectedRoute>< DirectMessages /></ProtectedRoute>}/>
          <Route path="/schools" element={<ProtectedRoute><Schools /></ProtectedRoute>} />
          <Route path="/courses" element={<ProtectedRoute><Courses /></ProtectedRoute>} />
          <Route path="/courses/:id" element={<ProtectedRoute><CourseDetail /></ProtectedRoute>} />
          <Route path="/ask-ai" element={<ProtectedRoute><StudyLinkAI /></ProtectedRoute>} />
          <Route
            path="/admin/academic"
            element={
              <AdminRoute>
                <AdminAcademic />
              </AdminRoute>
            }
          />
          <Route path="/groups" element={<ProtectedRoute><StudyGroups /></ProtectedRoute>} />
          <Route path="/groups/new" element={<ProtectedRoute><StudyGroups initialShowForm /></ProtectedRoute>} />
          <Route path="/groups/:id" element={<ProtectedRoute><GroupDetail /></ProtectedRoute>} />
          <Route path="/sessions" element={<ProtectedRoute><Sessions /></ProtectedRoute>} />
          <Route path="/learning" element={<ProtectedRoute><LearningHub /></ProtectedRoute>} />
          <Route path="/resources" element={<ProtectedRoute><Resources /></ProtectedRoute>} />
          <Route path="/library" element={<ProtectedRoute><Library /></ProtectedRoute>} />
          <Route path="/resources/:id" element={<ProtectedRoute><ResourceDetail /></ProtectedRoute>} />
          <Route
            path="/complaints"
            element={
              <ProtectedRoute>
                {getStoredUser()?.role === 'student'
                  ? <StudentComplaints />
                  : <Navigate to="/admin" replace />}
              </ProtectedRoute>
            }
          />
          <Route path="/profile" element={<ProtectedRoute><Profile /></ProtectedRoute>} />
          <Route path="*" element={<Navigate to={isAuthenticated ? '/schools' : '/'} replace />} />
        </Routes>
      </main>
    </div>
  );
}

export default App;
