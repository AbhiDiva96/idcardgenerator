import { useState, type FormEvent } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { FileSpreadsheet, IdCard, ShieldCheck, Printer } from 'lucide-react';
import { ApiError } from '../../core/http/ApiError';
import { useAuth } from '../../hooks/useAuth';
import { Alert, Button, PasswordField, TextField } from '../../components/ui';

export default function LoginPage() {
  const { user, loading, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!loading && user) return <Navigate to={(location.state as { from?: string } | null)?.from ?? '/'} replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(email, password);
      navigate((location.state as { from?: string } | null)?.from ?? '/', { replace: true });
    } catch (err) {
      setError(ApiError.messageOf(err, 'Sign-in failed'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth">
      <aside className="auth-aside">
        <div className="brand" style={{ padding: 0 }}>
          <span className="brand-mark"><img src="/avcreationlogo.png" alt="AV Creation" /></span> <span className="brand-text"><strong>IdCard</strong><small>by avcreation</small></span>
        </div>
        <div>
          <h1 style={{ fontSize: 34, lineHeight: 1.15, maxWidth: 420 }}>Print-ready student ID cards for every school.</h1>
          <ul>
            <li><FileSpreadsheet size={18} /> Import whole classes from Excel</li>
            <li><IdCard size={18} /> Per-school card templates</li>
            <li><Printer size={18} /> Batch PDFs ready for printing</li>
            <li><ShieldCheck size={18} /> Strict school-level data isolation</li>
          </ul>
        </div>
        <span style={{ color: '#fcd34d', fontSize: 12.5 }}>Multi-school ID card platform</span>
      </aside>
      <main className="auth-main">
        <form className="auth-card stack" onSubmit={submit}>
          <div>
            <h1>Welcome back</h1>
            <p className="muted">Sign in to manage students and ID cards.</p>
          </div>
          {error && <Alert tone="danger">{error}</Alert>}
          <TextField label="Email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
          <PasswordField label="Password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          <Button variant="primary" type="submit" loading={busy} style={{ height: 40 }}>Sign in</Button>
        </form>
      </main>
    </div>
  );
}
