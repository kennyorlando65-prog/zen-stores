import { Link, NavLink, useLocation } from 'react-router-dom';
import { useState } from 'react';
import { useCart } from '../lib/cart-context';
import { useAuth } from '../lib/auth-context';
import { Logo } from './ui';

const NAV = [
  { to: '/', label: 'Shop', end: true },
  { to: '/how-it-works', label: 'How it works' },
  { to: '/shipping', label: 'Shipping rates' },
  { to: '/track', label: 'Track order' },
];

export default function Header() {
  const { count } = useCart();
  const { user, profile, isAdmin, isVendor, signOut } = useAuth();
  const [open, setOpen] = useState(false);
  const loc = useLocation();

  const close = () => setOpen(false);

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-cream/90 backdrop-blur-md">
      <div className="shell flex h-16 items-center justify-between gap-4">
        <div className="flex items-center gap-7">
          <Logo />
          <nav className="hidden items-center gap-1 md:flex">
            {NAV.map((n) => (
              <NavLink
                key={n.to}
                to={n.to}
                end={n.end}
                className={({ isActive }) =>
                  `rounded-full px-3 py-2 text-[13.5px] font-medium transition-colors ${
                    isActive ? 'bg-sand text-ink' : 'text-ink2 hover:bg-sand/70'
                  }`
                }
              >
                {n.label}
              </NavLink>
            ))}
          </nav>
        </div>

        <div className="flex items-center gap-1.5">
          {isAdmin && (
            <Link to="/admin" className="btn-ghost btn-sm hidden sm:inline-flex">
              Admin
            </Link>
          )}
          {isVendor && (
            <Link to="/vendor" className="btn-ghost btn-sm hidden sm:inline-flex">
              Vendor
            </Link>
          )}

          <Link
            to="/cart"
            className="relative rounded-full p-2.5 text-ink2 transition-colors hover:bg-sand"
            aria-label={`Cart, ${count} item${count === 1 ? '' : 's'}`}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path
                d="M6 7h12l-1.2 10.2a2 2 0 0 1-2 1.8H9.2a2 2 0 0 1-2-1.8L6 7Z"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinejoin="round"
              />
              <path d="M9.5 7V5.8a2.5 2.5 0 0 1 5 0V7" stroke="currentColor" strokeWidth="1.6" />
            </svg>
            {count > 0 && (
              <span className="absolute -right-0.5 -top-0.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-accent px-1 text-[10px] font-bold text-white">
                {count}
              </span>
            )}
          </Link>

          {user ? (
            <div className="hidden items-center gap-1.5 sm:flex">
              <Link to="/account" className="btn-quiet btn-sm">
                {profile?.full_name?.split(' ')[0] || 'Account'}
              </Link>
              <button type="button" onClick={signOut} className="btn-quiet btn-sm">
                Sign out
              </button>
            </div>
          ) : (
            <Link to="/signin" className="btn-dark btn-sm hidden sm:inline-flex">
              Sign in
            </Link>
          )}

          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className="rounded-full p-2.5 text-ink2 hover:bg-sand md:hidden"
            aria-label="Menu"
            aria-expanded={open}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M4 7h16M4 12h16M4 17h16" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
            </svg>
          </button>
        </div>
      </div>

      {open && (
        <div className="border-t border-line bg-cream md:hidden">
          <div className="shell flex flex-col py-2">
            {NAV.map((n) => (
              <Link
                key={n.to}
                to={n.to}
                onClick={close}
                className="rounded-lg px-2 py-3 text-sm font-medium text-ink2 hover:bg-sand"
              >
                {n.label}
              </Link>
            ))}
            <div className="divider my-2" />
            {isAdmin && (
              <Link to="/admin" onClick={close} className="rounded-lg px-2 py-3 text-sm font-medium">
                Admin panel
              </Link>
            )}
            {isVendor && (
              <Link to="/vendor" onClick={close} className="rounded-lg px-2 py-3 text-sm font-medium">
                Vendor dashboard
              </Link>
            )}
            {user ? (
              <>
                <Link to="/account" onClick={close} className="rounded-lg px-2 py-3 text-sm font-medium">
                  My account
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    close();
                    signOut();
                  }}
                  className="rounded-lg px-2 py-3 text-left text-sm font-medium text-ink2"
                >
                  Sign out
                </button>
              </>
            ) : (
              <Link to="/signin" onClick={close} className="rounded-lg px-2 py-3 text-sm font-medium">
                Sign in
              </Link>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
