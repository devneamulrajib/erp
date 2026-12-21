import { Navigate } from 'react-router-dom';
import { getPortalUser } from '../api/portalAuth';

export default function PortalProtectedRoute({ children, allowedRoles }) {
  const token = localStorage.getItem('portalToken');
  if (!token) {
    return <Navigate to="/portal/login" replace />;
  }

  if (Array.isArray(allowedRoles) && allowedRoles.length) {
    const user = getPortalUser();
    const role = user?.role;
    if (!role || !allowedRoles.includes(role)) {
      return <Navigate to="/portal/dashboard" replace />;
    }
  }

  return children;
}
