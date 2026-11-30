import { Routes, Route, useLocation, Link } from 'react-router-dom';
import { useEffect } from 'react';
import Header from './components/Header';
import Footer from './components/Footer';
import { useStore } from './lib/store-context';
import { useAuth } from './lib/auth-context';
import { Notice } from './components/ui';

import Home from './pages/Home';
import Product from './pages/Product';
import Cart from './pages/Cart';
import Checkout from './pages/Checkout';
import Order from './pages/Order';
import Track from './pages/Track';
import Account from './pages/Account';
import SignIn from './pages/SignIn';
import StaffSignIn from './pages/StaffSignIn';
import ChangePassword from './pages/ChangePassword';
import Vendor from './pages/Vendor';
import Admin from './pages/Admin';
import { HowItWorks, ShippingRates, Refunds, Contact } from './pages/Content';

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

/** Shown above the storefront while the admin has not opened the store yet. */
function ClosedBanner() {
  const { settings } = useStore();
  const { isAdmin } = useAuth();
  const { pathname } = useLocation();

  if (!settings || settings.store_open) return null;
  if (pathname.startsWith('/admin') || pathname.startsWith('/staff') || pathname.startsWith('/vendor')) {
    return null;
  }

  return (
    <div className="shell pt-4">
      <Notice tone="warn" title="The store is not open yet">
        {settings.store_closed_message}{' '}
        {isAdmin && (
          <Link to="/admin" className="font-semibold underline">
            Open it in the admin panel
          </Link>
        )}
      </Notice>
    </div>
  );
}

function NotFound() {
  return (
    <div className="shell py-24 text-center">
      <p className="eyebrow mb-2">404</p>
      <h1 className="h2 mb-3">That page does not exist</h1>
      <p className="mb-6 text-sm text-muted">The link may be old, or the product may have been removed.</p>
      <Link to="/" className="btn-primary btn-sm">Back to the catalogue</Link>
    </div>
  );
}

export default function App() {
  return (
    <div className="flex min-h-screen flex-col">
      <ScrollToTop />
      <Header />
      <ClosedBanner />
      <main className="flex-1">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/product/:id" element={<Product />} />
          <Route path="/cart" element={<Cart />} />
          <Route path="/checkout" element={<Checkout />} />
          <Route path="/order/:reference" element={<Order />} />
          <Route path="/track" element={<Track />} />
          <Route path="/account" element={<Account />} />
          <Route path="/signin" element={<SignIn />} />
          <Route path="/staff" element={<StaffSignIn />} />
          <Route path="/staff/password" element={<ChangePassword />} />
          <Route path="/vendor" element={<Vendor />} />
          <Route path="/admin" element={<Admin />} />
          <Route path="/how-it-works" element={<HowItWorks />} />
          <Route path="/shipping" element={<ShippingRates />} />
          <Route path="/refunds" element={<Refunds />} />
          <Route path="/contact" element={<Contact />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </main>
      <Footer />
    </div>
  );
}
