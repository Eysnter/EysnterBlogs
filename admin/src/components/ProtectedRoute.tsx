import { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { isAuthenticated } from '../utils/auth';
import { authReady } from '../config/api';

interface ProtectedRouteProps {
  children: React.ReactNode;
}

export default function ProtectedRoute({ children }: ProtectedRouteProps) {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    void authReady.finally(() => setReady(true));
  }, []);

  if (!ready) return <div className="wc-loading" role="status" aria-live="polite" style={{minHeight:"100dvh"}}><Loader2 size={18} className="wc-spinner" aria-hidden="true"/> 正在恢复登录状态…</div>;
  if (!isAuthenticated()) {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
}

