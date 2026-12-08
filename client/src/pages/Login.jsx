import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FiEye, FiEyeOff, FiMail, FiLock, FiArrowRight } from 'react-icons/fi';
import api from '../api/axios';
import trikonLogo from '../assets/trikon-logo.png';
import loginVideo from '../assets/login-video.mp4';
import { homePathFor } from '../config/permissions';

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  // The background video is ~24 MB: attach it only after the page has loaded so
  // it never competes with the login form/JS, and skip it on data-saver.
  const [videoSrc, setVideoSrc] = useState(null);

  const navigate = useNavigate();

  useEffect(() => {
    if (navigator.connection?.saveData) return undefined;
    let timer;
    const start = () => { timer = setTimeout(() => setVideoSrc(loginVideo), 300); };
    if (document.readyState === 'complete') start();
    else window.addEventListener('load', start, { once: true });
    return () => {
      clearTimeout(timer);
      window.removeEventListener('load', start);
    };
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (loading) return;

    setError('');

    if (!email || !password) {
      setError('Please enter your email and password.');
      return;
    }

    try {
      setLoading(true);

      const { data } = await api.post('/auth/login', {
        email,
        password,
      });

      localStorage.setItem('token', data.token);
      localStorage.setItem('user', JSON.stringify(data.user));
      // Section-restricted users land on their personal workspace.
      navigate(homePathFor(data.user));
    } catch (err) {
      setError(
        err.response?.data?.message ||
          'Invalid email or password. Please try again.'
      );
    } finally {
      setLoading(false);
    }
  };

  const inputCls =
    'h-11 w-full rounded-lg border border-slate-200 bg-white pl-10 text-sm text-slate-900 shadow-xs outline-none transition placeholder:text-slate-400 hover:border-slate-300 focus:border-petrol-500 focus:ring-4 focus:ring-petrol-500/15';

  return (
    <div className="grid min-h-screen bg-white lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
      {/* Brand panel */}
      <aside className="relative hidden overflow-hidden bg-petrol-950 text-white lg:flex lg:flex-col">
        {videoSrc && (
          <video
            className="absolute inset-0 h-full w-full object-cover opacity-25 mix-blend-luminosity"
            src={videoSrc}
            autoPlay
            loop
            muted
            playsInline
            preload="none"
          />
        )}
        <div className="absolute inset-0 bg-[radial-gradient(120%_80%_at_0%_0%,rgba(26,130,145,0.55)_0%,rgba(6,37,42,0.2)_55%,rgba(6,37,42,0.9)_100%)]" />
        <div
          className="absolute inset-0 opacity-[0.07]"
          style={{ backgroundImage: 'linear-gradient(#fff 1px, transparent 1px), linear-gradient(90deg, #fff 1px, transparent 1px)', backgroundSize: '44px 44px' }}
        />

        <div className="relative z-10 flex items-center gap-3 p-10">
          <span className="flex size-10 items-center justify-center rounded-lg bg-white p-1.5 shadow-sm">
            <img src={trikonLogo} alt="TRIKON" className="h-full w-full object-contain" />
          </span>
          <span className="flex items-center gap-2.5">
            <span className="text-[15px] font-semibold uppercase tracking-[0.22em]">Trikon</span>
            <span className="h-6 w-px bg-white/25" />
            <span className="flex flex-col gap-0.5 text-[9px] font-medium uppercase tracking-[0.28em] leading-none">
              <span className="text-white/60">Holdings</span>
              <span className="text-saffron-300">ERP</span>
            </span>
          </span>
        </div>

        <div className="relative z-10 mt-auto max-w-[540px] p-10 pb-12">
          <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs font-medium text-white/80 backdrop-blur">
            <span className="size-1.5 rounded-full bg-saffron-400" /> Projects · Finance · People · Inventory
          </span>
          <h2 className="mt-5 text-[40px] font-semibold leading-[1.08] tracking-[-0.03em] text-white">
            Run every part of Trikon from one calm workspace.
          </h2>
          <p className="mt-4 max-w-[440px] text-[15px] leading-relaxed text-white/65">
            Live numbers, approvals and reports for projects, accounts, HR and stock, built for long working days.
          </p>

          <dl className="mt-10 grid grid-cols-3 divide-x divide-white/10 overflow-hidden rounded-xl border border-white/10 bg-white/[0.04] backdrop-blur">
            {[
              ['Approvals', 'In one queue'],
              ['Reports', 'PDF & Excel'],
              ['Payroll', 'Auto payslips'],
            ].map(([k, v]) => (
              <div key={k} className="px-4 py-3.5">
                <dt className="text-[13px] font-semibold text-white">{k}</dt>
                <dd className="mt-0.5 text-xs text-white/55">{v}</dd>
              </div>
            ))}
          </dl>
        </div>
      </aside>

      {/* Form panel */}
      <main className="relative flex items-center justify-center px-6 py-12 sm:px-12">
        <div className="w-full max-w-[380px]">
          <div className="mb-10 flex items-center gap-3 lg:hidden">
            <span className="flex size-10 items-center justify-center rounded-lg bg-white p-1.5 ring-1 ring-slate-200">
              <img src={trikonLogo} alt="TRIKON" className="h-full w-full object-contain" />
            </span>
            <div>
              <p className="text-sm font-semibold uppercase tracking-[0.18em] text-slate-900">Trikon</p>
              <p className="text-xs text-slate-500">Holdings ERP</p>
            </div>
          </div>

          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-petrol-700">Welcome back</p>
          <h1 className="mt-2 text-[30px] font-semibold leading-tight tracking-[-0.03em] text-slate-950">Sign in to Trikon ERP</h1>
          <p className="mt-2 text-sm leading-6 text-slate-500">Use your work email and password.</p>

          {error && (
            <div role="alert" className="mt-6 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-8 space-y-5">
            <div>
              <label htmlFor="login-email" className="mb-1.5 block text-[13px] font-medium text-slate-800">Email</label>
              <div className="relative">
                <FiMail size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  id="login-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@company.com"
                  autoComplete="email"
                  autoFocus
                  className={`${inputCls} pr-3`}
                />
              </div>
            </div>

            <div>
              <label htmlFor="login-password" className="mb-1.5 block text-[13px] font-medium text-slate-800">Password</label>
              <div className="relative">
                <FiLock size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  autoComplete="current-password"
                  className={`${inputCls} pr-11`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-1.5 top-1/2 flex size-8 -translate-y-1/2 items-center justify-center rounded-md text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                >
                  {showPassword ? <FiEyeOff size={16} /> : <FiEye size={16} />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="group flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-petrol-600 text-sm font-semibold text-white shadow-[0_1px_2px_rgba(6,37,42,0.2),inset_0_1px_0_rgba(255,255,255,0.12)] transition hover:bg-petrol-700 active:bg-petrol-800 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? (
                <>
                  <span className="size-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                  Signing in...
                </>
              ) : (
                <>
                  Sign in
                  <FiArrowRight size={16} className="transition-transform group-hover:translate-x-0.5" />
                </>
              )}
            </button>
          </form>

          <p className="mt-8 border-t border-slate-100 pt-5 text-center text-xs text-slate-400">
            Press Enter to sign in · Trikon Holdings Ltd.
          </p>
        </div>
      </main>
    </div>
  );
}