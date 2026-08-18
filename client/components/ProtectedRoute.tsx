import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { isChefLoggedIn } from '../lib/authService';

export default function ProtectedRoute() {
  const location = useLocation();

  if (!isChefLoggedIn()) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  return <Outlet />;
}
