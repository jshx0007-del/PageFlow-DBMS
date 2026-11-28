import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from './auth';
import Layout from './components/Layout';
import { Spinner } from './components/ui';
import Login from './pages/Login';
import Signup from './pages/Signup';

const Dashboard = lazy(() => import('./pages/Dashboard'));
const Books = lazy(() => import('./pages/Books'));
const Members = lazy(() => import('./pages/Members'));
const MemberDetail = lazy(() => import('./pages/MemberDetail'));
const Circulation = lazy(() => import('./pages/Circulation'));
const Explorer = lazy(() => import('./pages/Explorer'));
const Playground = lazy(() => import('./pages/Playground'));
const SignupRequests = lazy(() => import('./pages/SignupRequests'));

export default function App() {
  const { user, ready, isLibrarian, signedOut } = useAuth();
  const location = useLocation();
  if (!ready) return <Spinner />;

  if (!user) {
    return (
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/signup" element={<Signup />} />
        <Route path="*" element={<Navigate to="/login" replace state={{ from: signedOut ? '/' : location.pathname }} />} />
      </Routes>
    );
  }

  // UI guards only improve navigation; the API enforces every permission itself.
  const staff = (el) => (isLibrarian ? el : <Navigate to="/" replace />);
  return (
    <Suspense fallback={<Spinner />}>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Dashboard />} />
          <Route path="books" element={<Books />} />
          <Route path="members" element={staff(<Members />)} />
          <Route path="members/:id" element={staff(<MemberDetail />)} />
          <Route path="signup-requests" element={staff(<SignupRequests />)} />
          <Route path="circulation" element={staff(<Circulation />)} />
          <Route path="my-library" element={isLibrarian ? <Navigate to="/" replace /> : <MemberDetail own />} />
          <Route path="explorer" element={<Explorer />} />
          <Route path="playground" element={<Playground />} />
        </Route>
        <Route path="/login" element={<Navigate to={location.state?.from || '/'} replace />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}
