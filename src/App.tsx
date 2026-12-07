import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { StorefrontProvider } from './context/StorefrontContext';
import { CartProvider } from './context/CartContext';
import { AdminAuthProvider } from './context/AdminAuthContext';
import { PublicLayout } from './components/PublicLayout';
import { HomePage } from './pages/HomePage';
import { MenuPage } from './pages/MenuPage';
import { FoodDetailsPage } from './pages/FoodDetailsPage';
import { CartPage } from './pages/CartPage';
import { CheckoutPage } from './pages/CheckoutPage';
import { OrderTrackingPage } from './pages/OrderTrackingPage';
import { AboutPage } from './pages/AboutPage';
import { GalleryPage } from './pages/GalleryPage';
import { ReviewsPage } from './pages/ReviewsPage';
import { ContactPage } from './pages/ContactPage';
import { EventsPage } from './pages/EventsPage';
import { AdminLoginPage } from './pages/admin/AdminLoginPage';
import { AdminLayout } from './pages/admin/AdminLayout';
import { OverviewAndReportsSection } from './pages/admin/sections/OverviewAndReportsSection';
import { OrdersAndPaymentsSection } from './pages/admin/sections/OrdersAndPaymentsSection';
import { MenuAndCategoriesSection } from './pages/admin/sections/MenuAndCategoriesSection';
import { CustomersReviewsPromosSection } from './pages/admin/sections/CustomersReviewsPromosSection';
import { ContentCmsSection } from './pages/admin/sections/ContentCmsSection';
import { SettingsAndOperationsSection } from './pages/admin/sections/SettingsAndOperationsSection';
import { StaffLogsAccountSection } from './pages/admin/sections/StaffLogsAccountSection';

export default function App() {
  return (
    <BrowserRouter>
      <StorefrontProvider>
        <CartProvider>
          <AdminAuthProvider>
            <Routes>
              {/* Public Restaurant Storefront */}
              <Route element={<PublicLayout />}>
                <Route path="/" element={<HomePage />} />
                <Route path="/menu" element={<MenuPage />} />
                <Route path="/menu/:slugOrId" element={<FoodDetailsPage />} />
                <Route path="/cart" element={<CartPage />} />
                <Route path="/checkout" element={<CheckoutPage />} />
                <Route path="/track-order" element={<OrderTrackingPage />} />
                <Route path="/about" element={<AboutPage />} />
                <Route path="/gallery" element={<GalleryPage />} />
                <Route path="/reviews" element={<ReviewsPage />} />
                <Route path="/contact" element={<ContactPage />} />
                <Route path="/events" element={<EventsPage />} />
              </Route>

              {/* Admin Login */}
              <Route path="/admin/login" element={<AdminLoginPage />} />

              {/* Protected Admin Dashboard (all 24 sections) */}
              <Route path="/admin" element={<AdminLayout />}>
                <Route index element={<Navigate to="/admin/dashboard" replace />} />
                <Route path="dashboard" element={<OverviewAndReportsSection mode="overview" />} />
                <Route path="overview" element={<OverviewAndReportsSection mode="overview" />} />
                <Route path="orders" element={<OrdersAndPaymentsSection mode="orders" />} />
                <Route path="menu" element={<MenuAndCategoriesSection mode="menu" />} />
                <Route path="categories" element={<MenuAndCategoriesSection mode="categories" />} />
                <Route path="pricing" element={<MenuAndCategoriesSection mode="pricing" />} />
                <Route path="payments" element={<OrdersAndPaymentsSection mode="payments" />} />
                <Route path="customers" element={<CustomersReviewsPromosSection mode="customers" />} />
                <Route path="reviews" element={<CustomersReviewsPromosSection mode="reviews" />} />
                <Route path="promotions" element={<CustomersReviewsPromosSection mode="promotions" />} />
                <Route path="homepage" element={<ContentCmsSection mode="homepage" />} />
                <Route path="slides" element={<ContentCmsSection mode="slides" />} />
                <Route path="gallery" element={<ContentCmsSection mode="gallery" />} />
                <Route path="about" element={<ContentCmsSection mode="about" />} />
                <Route path="contact-info" element={<SettingsAndOperationsSection mode="contact-info" />} />
                <Route path="delivery" element={<SettingsAndOperationsSection mode="delivery" />} />
                <Route path="bank" element={<SettingsAndOperationsSection mode="bank" />} />
                <Route path="whatsapp" element={<SettingsAndOperationsSection mode="whatsapp" />} />
                <Route path="events" element={<SettingsAndOperationsSection mode="events" />} />
                <Route path="messages" element={<SettingsAndOperationsSection mode="messages" />} />
                <Route path="site-settings" element={<SettingsAndOperationsSection mode="site-settings" />} />
                <Route path="staff" element={<StaffLogsAccountSection mode="staff" />} />
                <Route path="logs" element={<StaffLogsAccountSection mode="logs" />} />
                <Route path="reports" element={<OverviewAndReportsSection mode="reports" />} />
                <Route path="account" element={<StaffLogsAccountSection mode="account" />} />
              </Route>

              {/* Catch-all */}
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </AdminAuthProvider>
        </CartProvider>
      </StorefrontProvider>
    </BrowserRouter>
  );
}
