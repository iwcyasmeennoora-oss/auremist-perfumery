import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  BarChart3,
  Bell,
  Boxes,
  ChevronRight,
  FolderTree,
  LayoutDashboard,
  Loader2,
  LogOut,
  Menu,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Store,
  Tag,
  Truck,
  X,
} from 'lucide-react';
import {
  INITIAL_ADMIN_CATEGORIES,
  INITIAL_ADMIN_COUPONS,
  INITIAL_ADMIN_PRODUCTS,
  INITIAL_STORE_SETTINGS,
  ORDER_STATUS_META,
  PAYMENT_STATUS_META,
} from '../../data/adminDemoData';
import {
  adjustAdminInventory,
  createAdminCategory,
  createAdminCoupon,
  deleteAdminCategory,
  deleteAdminCoupon,
  deleteAdminProduct,
  fetchAdminBootstrap,
  fetchAdminSession,
  logoutAdmin,
  reviewAdminOrderPayment,
  saveAdminOrderInternalNote,
  saveAdminProduct,
  saveAdminStoreSettings,
  toggleAdminCategory,
  toggleAdminCoupon,
  toggleAdminProductStatus,
  updateAdminCategory,
  updateAdminCoupon,
  updateAdminNotification,
  updateAdminOrder,
  updateAdminOrderShipment,
} from '../../lib/adminApi';
import { LUXURY_EASE } from '../../lib/motion';
import {
  mapAdminZonesToOptions,
  setServerDeliveryZones,
  setServerStoreConfig,
} from '../../lib/shipping';
import {
  AdminActivityEntry,
  AdminCategoryRecord,
  AdminCouponRecord,
  AdminNotificationEntry,
  AdminOrderRecord,
  AdminOrderStatus,
  AdminProductRecord,
  AdminSection,
  AdminSession,
  AdminStoreSettings,
} from '../../types/admin';
import { FloralEmblem } from '../FloralEmblem';
import { AdminCategoriesView } from './AdminCategoriesView';
import { AdminCouponsView } from './AdminCouponsView';
import { AdminInventoryView } from './AdminInventoryView';
import { AdminLoginPage } from './AdminLoginPage';
import { AdminNotificationsView } from './AdminNotificationsView';
import { AdminOrderDetailModal } from './AdminOrderDetailModal';
import { AdminOrdersView } from './AdminOrdersView';
import { AdminOverviewView } from './AdminOverviewView';
import { AdminPaymentVerificationView } from './AdminPaymentVerificationView';
import { AdminProductsView } from './AdminProductsView';
import { AdminReportsView } from './AdminReportsView';
import { AdminSettingsView } from './AdminSettingsView';
import { AdminShipmentsView } from './AdminShipmentsView';

interface AdminDashboardProps {
  activeSection: AdminSection;
  onNavigateSection: (
    section: AdminSection,
    options?: { replace?: boolean },
  ) => void;
  onReturnToStorefront: () => void;
}

const SIDEBAR_MENU: Array<{
  id: Exclude<AdminSection, 'login'>;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'dashboard', label: 'Dashboard Overview', icon: LayoutDashboard },
  { id: 'orders', label: 'Orders', icon: ShoppingBag },
  {
    id: 'payment-verification',
    label: 'Payment Verification',
    icon: ShieldCheck,
  },
  { id: 'products', label: 'Products', icon: Package },
  { id: 'inventory', label: 'Inventory', icon: Boxes },
  { id: 'categories', label: 'Categories', icon: FolderTree },
  { id: 'coupons', label: 'Coupons', icon: Tag },
  { id: 'shipments', label: 'Shipment Management', icon: Truck },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'reports', label: 'Reports', icon: BarChart3 },
  { id: 'settings', label: 'Store Settings', icon: Settings },
];

const SECTION_TITLES: Record<Exclude<AdminSection, 'login'>, string> = {
  dashboard: 'Dashboard Overview',
  orders: 'Order Management',
  'payment-verification': 'Payment Verification',
  products: 'Products',
  inventory: 'Inventory Management',
  categories: 'Categories',
  coupons: 'Coupons',
  shipments: 'Shipment Management',
  notifications: 'Notifications',
  reports: 'Reports & Analytics',
  settings: 'Store Settings',
};

export function AdminDashboard({
  activeSection,
  onNavigateSection,
  onReturnToStorefront,
}: AdminDashboardProps) {
  const [session, setSession] = useState<AdminSession | null>(null);
  const [isCheckingSession, setIsCheckingSession] = useState(true);
  const [isLoadingWorkspace, setIsLoadingWorkspace] = useState(false);
  const [missingEnv, setMissingEnv] = useState<string[]>([]);
  const [configMessage, setConfigMessage] = useState<string | undefined>(
    undefined,
  );
  const [actionError, setActionError] = useState<string | null>(null);

  const intendedSectionRef = useRef<Exclude<AdminSection, 'login'>>(
    activeSection !== 'login' ? activeSection : 'dashboard',
  );
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [topSearch, setTopSearch] = useState('');
  const [ordersSearchExternal, setOrdersSearchExternal] = useState('');
  const [productsSearchExternal, setProductsSearchExternal] = useState('');

  const [orders, setOrders] = useState<AdminOrderRecord[]>([]);
  const [products, setProducts] = useState<AdminProductRecord[]>(
    INITIAL_ADMIN_PRODUCTS,
  );
  const [categories, setCategories] = useState<AdminCategoryRecord[]>(
    INITIAL_ADMIN_CATEGORIES,
  );
  const [coupons, setCoupons] = useState<AdminCouponRecord[]>(
    INITIAL_ADMIN_COUPONS,
  );
  const [notifications, setNotifications] = useState<AdminNotificationEntry[]>(
    [],
  );
  const [settings, setSettings] = useState<AdminStoreSettings>(
    INITIAL_STORE_SETTINGS,
  );
  const [activity, setActivity] = useState<AdminActivityEntry[]>([]);
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);

  const loadWorkspaceData = useCallback(async () => {
    setIsLoadingWorkspace(true);
    setActionError(null);
    try {
      const payload = await fetchAdminBootstrap();
      setOrders(payload.orders);
      setProducts(payload.products);
      setCategories(payload.categories);
      setCoupons(payload.coupons);
      setSettings(payload.settings);
      setNotifications(payload.notifications);
      setActivity(payload.activity);
      setServerStoreConfig(payload.settings);
      setServerDeliveryZones(
        mapAdminZonesToOptions(payload.settings.deliveryZones),
      );
    } catch (error) {
      setActionError(
        error instanceof Error
          ? error.message
          : 'Unable to load Supabase admin records.',
      );
    } finally {
      setIsLoadingWorkspace(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetchAdminSession().then((res) => {
      if (!active) return;
      if (res.missingEnv && res.missingEnv.length > 0) {
        setMissingEnv(res.missingEnv);
        setConfigMessage(res.message);
      }
      if (res.authenticated && res.admin) {
        setSession(res.admin);
      } else {
        setSession(null);
      }
      setIsCheckingSession(false);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (session) {
      void loadWorkspaceData();
    }
  }, [session, loadWorkspaceData]);

  useEffect(() => {
    if (isCheckingSession) return;
    if (!session && activeSection !== 'login') {
      intendedSectionRef.current = activeSection;
      onNavigateSection('login', { replace: true });
      return;
    }
    if (session && activeSection === 'login') {
      onNavigateSection(intendedSectionRef.current || 'dashboard', {
        replace: true,
      });
    }
  }, [session, isCheckingSession, activeSection, onNavigateSection]);

  useEffect(() => {
    if (activeSection !== 'orders' && ordersSearchExternal) {
      setOrdersSearchExternal('');
    }
    if (activeSection !== 'products' && productsSearchExternal) {
      setProductsSearchExternal('');
    }
  }, [activeSection, ordersSearchExternal, productsSearchExternal]);

  const selectedOrder = useMemo(
    () => orders.find((o) => o.id === selectedOrderId) ?? null,
    [orders, selectedOrderId],
  );

  const unreadNotificationsCount = useMemo(
    () => notifications.filter((n) => n.unread).length,
    [notifications],
  );

  const pendingVerificationCount = useMemo(
    () =>
      orders.filter(
        (o) =>
          o.paymentStatus === 'awaiting_verification' ||
          o.paymentStatus === 'reupload_requested',
      ).length,
    [orders],
  );

  const pushActivity = (entry: Omit<AdminActivityEntry, 'id' | 'timestamp'>) => {
    setActivity((prev) => [
      {
        ...entry,
        id: `act-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
        timestamp: new Date().toISOString(),
      },
      ...prev.slice(0, 14),
    ]);
  };

  const handleUpdateOrder = async (
    orderId: string,
    patch: Partial<Pick<AdminOrderRecord, 'orderStatus' | 'paymentStatus'>>,
  ) => {
    setActionError(null);
    const target = orders.find((o) => o.id === orderId);
    try {
      await updateAdminOrder(orderId, patch);
      setOrders((prev) =>
        prev.map((order) =>
          order.id === orderId ? { ...order, ...patch } : order,
        ),
      );
      if (target) {
        const updates: string[] = [];
        if (patch.orderStatus) {
          updates.push(
            `Order Status updated to ${ORDER_STATUS_META[patch.orderStatus].label}`,
          );
        }
        if (patch.paymentStatus) {
          updates.push(
            `Payment Status updated to ${PAYMENT_STATUS_META[patch.paymentStatus].label}`,
          );
        }
        if (updates.length > 0) {
          pushActivity({
            title: `Updated ${target.orderNumber}`,
            detail: updates.join(' · '),
            orderNumber: target.orderNumber,
            kind: patch.paymentStatus ? 'payment' : 'fulfillment',
          });
        }
      }
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : 'Failed to update order.',
      );
    }
  };

  const handleReviewPayment = async ({
    orderId,
    decision,
    note,
  }: {
    orderId: string;
    decision: 'verified' | 'rejected' | 'reupload_requested';
    note?: string;
  }) => {
    setActionError(null);
    const target = orders.find((o) => o.id === orderId);
    try {
      const result = await reviewAdminOrderPayment({ orderId, decision, note });
      setOrders((prev) =>
        prev.map((order) => {
          if (order.id !== orderId) return order;
          return {
            ...order,
            paymentStatus: result.paymentStatus,
            orderStatus: result.orderStatus,
            paymentReviewNote:
              result.paymentReviewNote ?? note ?? order.paymentReviewNote,
          };
        }),
      );
      if (target) {
        const title =
          decision === 'verified'
            ? `Payment verified for ${target.orderNumber}`
            : decision === 'rejected'
              ? `Payment rejected for ${target.orderNumber}`
              : `Re-upload requested for ${target.orderNumber}`;
        pushActivity({
          title,
          detail:
            note ||
            (decision === 'verified'
              ? 'Order status updated to Processing in Supabase.'
              : 'Payment verification review updated in Supabase.'),
          orderNumber: target.orderNumber,
          kind: 'payment',
        });
      }
    } catch (error) {
      setActionError(
        error instanceof Error
          ? error.message
          : 'Failed to save payment verification decision.',
      );
    }
  };

  const handleSaveInternalNote = async (
    orderId: string,
    internalNote: string,
  ) => {
    setActionError(null);
    const target = orders.find((o) => o.id === orderId);
    try {
      await saveAdminOrderInternalNote(orderId, internalNote);
      setOrders((prev) =>
        prev.map((order) =>
          order.id === orderId
            ? { ...order, internalPaymentNote: internalNote }
            : order,
        ),
      );
      if (target) {
        pushActivity({
          title: `Internal verification note saved (${target.orderNumber})`,
          detail: internalNote || 'Cleared internal verification note.',
          orderNumber: target.orderNumber,
          kind: 'payment',
        });
      }
    } catch (error) {
      setActionError(
        error instanceof Error
          ? error.message
          : 'Failed to save internal note.',
      );
    }
  };

  const handleSaveProduct = async (
    product: AdminProductRecord,
    isNew: boolean,
  ) => {
    setActionError(null);
    try {
      const saved = await saveAdminProduct(product, isNew);
      setProducts((prev) => {
        if (isNew) return [saved, ...prev];
        return prev.map((item) => (item.id === saved.id ? saved : item));
      });
      pushActivity({
        title: isNew
          ? `Added catalog fragrance: ${saved.name}`
          : `Updated catalog fragrance: ${saved.name}`,
        detail: `${saved.variants.length} bottle variants saved to Supabase.`,
        kind: 'inventory',
      });
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : 'Failed to save product.',
      );
    }
  };

  const handleDeleteProduct = async (productId: string) => {
    setActionError(null);
    const target = products.find((p) => p.id === productId);
    try {
      await deleteAdminProduct(productId);
      setProducts((prev) => prev.filter((p) => p.id !== productId));
      if (target) {
        pushActivity({
          title: `Deleted fragrance: ${target.name}`,
          detail: 'Removed product from Supabase catalog.',
          kind: 'inventory',
        });
      }
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : 'Failed to delete product.',
      );
    }
  };

  const handleToggleProductStatus = async (productId: string) => {
    setActionError(null);
    const target = products.find((p) => p.id === productId);
    if (!target) return;
    const nextStatus = target.status === 'active' ? 'draft' : 'active';
    try {
      await toggleAdminProductStatus(productId, nextStatus);
      setProducts((prev) =>
        prev.map((p) =>
          p.id === productId ? { ...p, status: nextStatus } : p,
        ),
      );
      pushActivity({
        title: `${target.name} set to ${nextStatus === 'active' ? 'Active' : 'Draft'}`,
        detail: 'Storefront product visibility saved to Supabase.',
        kind: 'inventory',
      });
    } catch (error) {
      setActionError(
        error instanceof Error
          ? error.message
          : 'Failed to update product visibility.',
      );
    }
  };

  const handleAdjustStock = async (
    productId: string,
    sku: string,
    nextStock: number,
  ) => {
    setActionError(null);
    const product = products.find((p) => p.id === productId);
    const variant = product?.variants.find((v) => v.sku === sku);
    if (!product || !variant) return;
    try {
      const inStockMap = await adjustAdminInventory([
        { productId, size: variant.size, stockCount: nextStock },
      ]);
      setProducts((prev) =>
        prev.map((item) => {
          if (item.id !== productId) return item;
          const updatedVariants = item.variants.map((v) =>
            v.sku === sku ? { ...v, stockCount: nextStock } : v,
          );
          return {
            ...item,
            inStock:
              inStockMap[productId] ??
              updatedVariants.some((v) => v.stockCount > 0),
            variants: updatedVariants,
          };
        }),
      );
      pushActivity({
        title: `Stock adjusted for ${sku}`,
        detail: `Variant quantity saved as ${nextStock} bottles in Supabase.`,
        kind: 'inventory',
      });
    } catch (error) {
      setActionError(
        error instanceof Error
          ? error.message
          : 'Failed to adjust inventory stock.',
      );
    }
  };

  const handleUpdateShipment = async ({
    orderId,
    courierName,
    trackingCode,
    orderStatus,
  }: {
    orderId: string;
    courierName: string;
    trackingCode: string;
    orderStatus: AdminOrderStatus;
    shipmentDate?: string;
  }) => {
    setActionError(null);
    const target = orders.find((o) => o.id === orderId);
    try {
      const result = await updateAdminOrderShipment({
        orderId,
        courierName,
        trackingCode,
        orderStatus,
      });
      setOrders((prev) =>
        prev.map((order) =>
          order.id === orderId
            ? {
                ...order,
                courierName: result.courierName,
                trackingCode: result.trackingCode,
                orderStatus: result.orderStatus,
                dispatchedAt: result.dispatchedAt ?? order.dispatchedAt,
              }
            : order,
        ),
      );
      if (target) {
        pushActivity({
          title: `Shipment updated for ${target.orderNumber}`,
          detail: `${result.courierName} · ${result.trackingCode} · ${ORDER_STATUS_META[result.orderStatus].label}`,
          orderNumber: target.orderNumber,
          kind: 'fulfillment',
        });
      }
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : 'Failed to save shipment.',
      );
    }
  };

  const handleTopSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    const raw = topSearch.trim();
    const q = raw.toLowerCase();
    if (!q) return;

    const matchedOrder = orders.find(
      (o) =>
        o.orderNumber.toLowerCase().includes(q) ||
        o.customer.fullName.toLowerCase().includes(q) ||
        o.customer.mobile.replace(/\s+/g, '').includes(q.replace(/\s+/g, '')),
    );

    if (matchedOrder) {
      setOrdersSearchExternal(raw);
      onNavigateSection('orders');
      setSelectedOrderId(matchedOrder.id);
      return;
    }

    const matchedProduct = products.find(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.variants.some((v) => v.sku.toLowerCase().includes(q)),
    );
    if (matchedProduct) {
      setProductsSearchExternal(raw);
      onNavigateSection('products');
      return;
    }

    setOrdersSearchExternal(raw);
    onNavigateSection('orders');
  };

  const handleSignOut = async () => {
    setSelectedOrderId(null);
    setMobileSidebarOpen(false);
    intendedSectionRef.current = 'dashboard';
    await logoutAdmin().catch(() => undefined);
    setSession(null);
    setOrders([]);
    setNotifications([]);
    setActivity([]);
    onNavigateSection('login');
  };

  if (isCheckingSession) {
    return (
      <div className="min-h-screen bg-[#F8F0E7] text-[#351522] flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3 text-center">
          <Loader2 className="w-7 h-7 animate-spin text-[#8C6526]" />
          <p className="font-serif text-xl">
            Verifying administrator session...
          </p>
        </div>
      </div>
    );
  }

  if (!session || activeSection === 'login') {
    return (
      <AdminLoginPage
        missingEnv={missingEnv}
        configMessage={configMessage}
        onSignIn={(nextSession) => {
          setSession(nextSession);
          const target =
            activeSection !== 'login'
              ? activeSection
              : intendedSectionRef.current || 'dashboard';
          onNavigateSection(target);
        }}
        onReturnToStorefront={onReturnToStorefront}
      />
    );
  }

  const currentSection = activeSection;
  const sectionTitle = SECTION_TITLES[currentSection];

  const renderSidebarContent = (isCompact: boolean, closeMobile?: () => void) => (
    <div className="flex flex-col h-full bg-[#351522] text-[#FFF5E9]">
      {/* Brand Header */}
      <div
        className={`h-16 px-4 border-b border-[#D6AD72]/25 flex items-center ${
          isCompact ? 'justify-center' : 'justify-between'
        } gap-2 shrink-0`}
      >
        <button
          type="button"
          onClick={() => {
            onNavigateSection('dashboard');
            closeMobile?.();
          }}
          className="flex items-center gap-2.5 min-w-0 cursor-pointer text-left"
        >
          <FloralEmblem className="w-6 h-6 text-[#D6AD72] shrink-0" />
          {!isCompact && (
            <div className="min-w-0">
              <span className="block font-serif text-lg font-semibold tracking-[0.16em] text-[#FFF5E9] truncate">
                AUREMIST
              </span>
              <span className="block text-[9px] uppercase tracking-[0.2em] text-[#D6AD72]">
                Admin Console
              </span>
            </div>
          )}
        </button>

        {closeMobile ? (
          <button
            type="button"
            onClick={closeMobile}
            aria-label="Close navigation menu"
            className="lg:hidden p-1.5 text-[#FFF5E9]/80 hover:text-[#D6AD72] cursor-pointer"
          >
            <X className="w-5 h-5" strokeWidth={1.6} />
          </button>
        ) : (
          !isCompact && (
            <button
              type="button"
              onClick={() => setSidebarCollapsed(true)}
              aria-label="Collapse sidebar"
              className="hidden lg:flex p-1.5 rounded text-[#FFF5E9]/70 hover:text-[#D6AD72] cursor-pointer"
            >
              <PanelLeftClose className="w-4 h-4" />
            </button>
          )
        )}
      </div>

      {/* 11 Admin Navigation Routes + Back to Store */}
      <nav
        aria-label="Admin sidebar menu"
        className="flex-1 overflow-y-auto px-3 py-4 space-y-1"
      >
        {SIDEBAR_MENU.map((item) => {
          const active = currentSection === item.id;
          const badgeCount =
            item.id === 'payment-verification'
              ? pendingVerificationCount
              : item.id === 'notifications'
                ? unreadNotificationsCount
                : 0;

          return (
            <button
              key={item.id}
              type="button"
              title={isCompact ? item.label : undefined}
              onClick={() => {
                onNavigateSection(item.id);
                closeMobile?.();
              }}
              className={`w-full flex items-center ${
                isCompact ? 'justify-center px-2' : 'justify-between px-3'
              } gap-2.5 py-2.5 rounded-lg text-xs sm:text-[13px] font-medium transition-colors cursor-pointer text-left min-h-[40px] ${
                active
                  ? 'bg-[#FFF5E9]/14 text-[#D6AD72] border border-[#D6AD72]/50'
                  : 'text-[#FFF5E9]/85 hover:bg-[#FFF5E9]/8 hover:text-[#FFF5E9] border border-transparent'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <item.icon
                  className={`w-4 h-4 shrink-0 ${
                    active ? 'text-[#D6AD72]' : 'text-[#FFF5E9]/75'
                  }`}
                  strokeWidth={1.7}
                />
                {!isCompact && <span className="truncate">{item.label}</span>}
              </span>

              {!isCompact && badgeCount > 0 && (
                <span className="px-1.5 py-0.5 rounded bg-[#D6AD72] text-[#351522] text-[10px] font-semibold tabular-nums shrink-0">
                  {badgeCount}
                </span>
              )}
            </button>
          );
        })}

        {/* Back to Store */}
        <div className="pt-3 mt-3 border-t border-[#D6AD72]/25">
          <button
            type="button"
            title={isCompact ? 'Back to Store' : undefined}
            onClick={() => {
              closeMobile?.();
              onReturnToStorefront();
            }}
            className={`w-full flex items-center ${
              isCompact ? 'justify-center px-2' : 'px-3'
            } gap-2.5 py-2.5 rounded-lg text-xs sm:text-[13px] font-medium text-[#FFF5E9]/90 hover:bg-[#FFF5E9]/10 hover:text-[#D6AD72] transition-colors cursor-pointer text-left min-h-[40px]`}
          >
            <Store className="w-4 h-4 shrink-0 text-[#D6AD72]" strokeWidth={1.7} />
            {!isCompact && <span>Back to Store</span>}
          </button>
        </div>
      </nav>

      {/* Expand Sidebar Button & Logout */}
      <div className="px-3 py-3 border-t border-[#D6AD72]/25 space-y-1.5 shrink-0">
        {isCompact && !closeMobile && (
          <button
            type="button"
            onClick={() => setSidebarCollapsed(false)}
            aria-label="Expand sidebar"
            className="w-full flex items-center justify-center py-2 rounded-lg text-[#D6AD72] hover:bg-[#FFF5E9]/10 cursor-pointer"
          >
            <PanelLeftOpen className="w-4 h-4" />
          </button>
        )}

        <button
          type="button"
          title={isCompact ? 'Sign Out' : undefined}
          onClick={handleSignOut}
          className={`w-full flex items-center ${
            isCompact ? 'justify-center px-2' : 'px-3'
          } gap-2.5 py-2 rounded-lg text-xs font-medium text-[#FFF5E9]/85 hover:bg-[#FFF5E9]/10 hover:text-[#D6AD72] transition-colors cursor-pointer`}
        >
          <LogOut className="w-4 h-4 shrink-0 text-[#D6AD72]" strokeWidth={1.7} />
          {!isCompact && <span>Sign Out</span>}
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F8F0E7] text-[#26151D] flex overflow-x-hidden">
      {/* Collapsible Desktop Left Sidebar */}
      <aside
        className={`hidden lg:block shrink-0 border-r border-[#D6AD72]/35 sticky top-0 h-screen transition-[width] duration-200 ${
          sidebarCollapsed ? 'w-[76px]' : 'w-[260px]'
        }`}
      >
        {renderSidebarContent(sidebarCollapsed)}
      </aside>

      {/* Responsive Mobile Sidebar Drawer */}
      <AnimatePresence>
        {mobileSidebarOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2, ease: LUXURY_EASE }}
              onClick={() => setMobileSidebarOpen(false)}
              className="fixed inset-0 bg-[#26151D]/55"
            />
            <motion.aside
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ duration: 0.24, ease: LUXURY_EASE }}
              className="relative z-10 w-72 max-w-[85vw] h-full border-r border-[#D6AD72]/40 shadow-2xl"
            >
              {renderSidebarContent(false, () => setMobileSidebarOpen(false))}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col bg-[#F8F0E7]">
        {/* Top Navigation Bar */}
        <header className="sticky top-0 z-30 bg-[#FFF5E9]/95 backdrop-blur-md border-b border-[#D6AD72]/40">
          <div className="px-4 sm:px-7 h-16 flex items-center justify-between gap-4">
            {/* Left: Mobile Trigger + Breadcrumb */}
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileSidebarOpen(true)}
                aria-label="Open admin sidebar"
                className="lg:hidden p-2 -ml-2 rounded-lg text-[#351522] hover:bg-[#F8F0E7] cursor-pointer min-w-[40px] min-h-[40px] flex items-center justify-center shrink-0"
              >
                <Menu className="w-5 h-5" strokeWidth={1.6} />
              </button>

              <nav
                aria-label="Admin breadcrumb"
                className="flex items-center gap-2 text-xs sm:text-sm min-w-0"
              >
                <span className="text-[#5C434E] whitespace-nowrap hidden sm:inline">
                  AUREMIST Admin
                </span>
                <ChevronRight
                  className="w-3.5 h-3.5 text-[#D6AD72] shrink-0 hidden sm:inline"
                  strokeWidth={1.6}
                  aria-hidden="true"
                />
                <h1 className="font-serif text-xl sm:text-2xl font-semibold text-[#351522] truncate">
                  {sectionTitle}
                </h1>
              </nav>
            </div>

            {/* Center/Right: Search, Refresh, Notifications, Profile & Sign Out */}
            <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
              <form
                onSubmit={handleTopSearchSubmit}
                className="hidden md:flex items-center relative"
              >
                <Search
                  className="w-3.5 h-3.5 text-[#5C434E] absolute left-3 pointer-events-none"
                  strokeWidth={1.6}
                />
                <input
                  type="search"
                  value={topSearch}
                  onChange={(e) => setTopSearch(e.target.value)}
                  placeholder="Quick find order # or SKU..."
                  aria-label="Quick search admin workspace"
                  className="w-48 lg:w-60 pl-8 pr-3 py-1.5 rounded-lg bg-[#F8F0E7] border border-[#D6AD72]/55 text-xs text-[#26151D] placeholder:text-[#5C434E]/65 focus:outline-none focus:border-[#351522]"
                />
              </form>

              <button
                type="button"
                onClick={() => void loadWorkspaceData()}
                disabled={isLoadingWorkspace}
                aria-label="Sync workspace data"
                title="Refresh data from Supabase"
                className="p-2 rounded-lg bg-[#F8F0E7] border border-[#D6AD72]/50 text-[#351522] hover:border-[#351522] transition-colors cursor-pointer min-w-[38px] min-h-[38px] flex items-center justify-center disabled:opacity-50"
              >
                <RefreshCw
                  className={`w-4 h-4 ${isLoadingWorkspace ? 'animate-spin' : ''}`}
                  strokeWidth={1.7}
                />
              </button>

              {/* Notification Icon */}
              <button
                type="button"
                onClick={() => onNavigateSection('notifications')}
                aria-label={`Notifications (${unreadNotificationsCount} unread)`}
                className="relative p-2 rounded-lg bg-[#F8F0E7] border border-[#D6AD72]/50 text-[#351522] hover:border-[#351522] transition-colors cursor-pointer min-w-[38px] min-h-[38px] flex items-center justify-center"
              >
                <Bell className="w-4 h-4" strokeWidth={1.7} />
                {unreadNotificationsCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[17px] h-[17px] px-1 rounded-full bg-[#351522] text-[#FFF5E9] border border-[#D6AD72] text-[10px] font-semibold tabular-nums flex items-center justify-center">
                    {unreadNotificationsCount}
                  </span>
                )}
              </button>

              {/* Admin Profile Area */}
              <div className="hidden sm:flex items-center gap-2.5 pl-2 border-l border-[#D6AD72]/35">
                <div className="w-8 h-8 rounded-full bg-[#351522] text-[#D6AD72] border border-[#D6AD72] flex items-center justify-center text-xs font-serif font-semibold uppercase">
                  {session.displayName.slice(0, 2)}
                </div>
                <div className="text-left leading-tight">
                  <p className="text-xs font-medium text-[#351522] truncate max-w-[150px]">
                    {session.email}
                  </p>
                  <p className="text-[10px] text-[#8C6526] capitalize">
                    {session.role || 'Administrator'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleSignOut}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F8F0E7] border border-[#D6AD72]/60 text-xs font-medium text-[#351522] hover:bg-[#351522] hover:text-[#FFF5E9] transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[38px]"
              >
                <LogOut className="w-3.5 h-3.5" strokeWidth={1.6} />
                <span className="hidden sm:inline">Sign Out</span>
              </button>
            </div>
          </div>
        </header>

        {/* Active Admin Route Page */}
        <main className="flex-1 px-4 sm:px-7 py-6 sm:py-8 max-w-[1440px] w-full mx-auto space-y-5">
          {actionError && (
            <div
              role="alert"
              className="p-4 rounded-xl bg-[#FDF3F5] border border-[#7A1D38]/40 flex items-center justify-between gap-3 text-xs sm:text-sm text-[#7A1D38]"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.8} />
                <span>{actionError}</span>
              </div>
              <button
                type="button"
                onClick={() => setActionError(null)}
                aria-label="Dismiss error"
                className="p-1 text-[#7A1D38] hover:text-[#351522] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {currentSection === 'dashboard' && (
            <AdminOverviewView
              orders={orders}
              products={products}
              lowStockThreshold={settings.lowStockThreshold}
              activity={activity}
              onNavigateSection={onNavigateSection}
              onSelectOrder={(order) => setSelectedOrderId(order.id)}
            />
          )}

          {currentSection === 'orders' && (
            <AdminOrdersView
              orders={orders}
              externalSearchQuery={ordersSearchExternal}
              onSelectOrder={(order) => setSelectedOrderId(order.id)}
              onUpdateOrderStatus={(orderId, orderStatus) =>
                void handleUpdateOrder(orderId, { orderStatus })
              }
            />
          )}

          {currentSection === 'payment-verification' && (
            <AdminPaymentVerificationView
              orders={orders}
              walletRecipientNumber={settings.walletRecipientNumber}
              onSelectOrder={(order) => setSelectedOrderId(order.id)}
              onReviewPayment={(params) => void handleReviewPayment(params)}
              onSaveInternalNote={(orderId, note) =>
                void handleSaveInternalNote(orderId, note)
              }
            />
          )}

          {currentSection === 'products' && (
            <AdminProductsView
              products={products}
              categories={categories}
              externalSearchQuery={productsSearchExternal}
              onSaveProduct={(product, isNew) =>
                void handleSaveProduct(product, isNew)
              }
              onDeleteProduct={(productId) =>
                void handleDeleteProduct(productId)
              }
              onToggleProductStatus={(productId) =>
                void handleToggleProductStatus(productId)
              }
            />
          )}

          {currentSection === 'inventory' && (
            <AdminInventoryView
              products={products}
              lowStockThreshold={settings.lowStockThreshold}
              onAdjustStock={(productId, sku, nextStock) =>
                void handleAdjustStock(productId, sku, nextStock)
              }
            />
          )}

          {currentSection === 'categories' && (
            <AdminCategoriesView
              categories={categories}
              products={products}
              onAddCategory={(cat) => {
                void createAdminCategory(cat)
                  .then((created) => {
                    setCategories((prev) => [...prev, created]);
                    pushActivity({
                      title: `Added category: ${created.name}`,
                      detail: 'Saved category to Supabase.',
                      kind: 'system',
                    });
                  })
                  .catch((err) =>
                    setActionError(
                      err instanceof Error
                        ? err.message
                        : 'Failed to create category.',
                    ),
                  );
              }}
              onUpdateCategory={(updated) => {
                void updateAdminCategory(updated)
                  .then((saved) => {
                    setCategories((prev) =>
                      prev.map((c) => (c.id === saved.id ? saved : c)),
                    );
                    pushActivity({
                      title: `Updated category: ${saved.name}`,
                      detail: 'Category changes saved to Supabase.',
                      kind: 'system',
                    });
                  })
                  .catch((err) =>
                    setActionError(
                      err instanceof Error
                        ? err.message
                        : 'Failed to update category.',
                    ),
                  );
              }}
              onDeleteCategory={(catId) => {
                const target = categories.find((c) => c.id === catId);
                void deleteAdminCategory(catId)
                  .then(() => {
                    setCategories((prev) => prev.filter((c) => c.id !== catId));
                    if (target) {
                      pushActivity({
                        title: `Deleted category: ${target.name}`,
                        detail: 'Removed category from Supabase.',
                        kind: 'system',
                      });
                    }
                  })
                  .catch((err) =>
                    setActionError(
                      err instanceof Error
                        ? err.message
                        : 'Failed to delete category.',
                    ),
                  );
              }}
              onToggleCategory={(catId) => {
                const target = categories.find((c) => c.id === catId);
                if (!target) return;
                void toggleAdminCategory(catId, !target.isActive)
                  .then((saved) => {
                    setCategories((prev) =>
                      prev.map((c) => (c.id === saved.id ? saved : c)),
                    );
                  })
                  .catch((err) =>
                    setActionError(
                      err instanceof Error
                        ? err.message
                        : 'Failed to toggle category.',
                    ),
                  );
              }}
            />
          )}

          {currentSection === 'coupons' && (
            <AdminCouponsView
              coupons={coupons}
              onAddCoupon={(coupon) => {
                void createAdminCoupon(coupon)
                  .then((created) => {
                    setCoupons((prev) => [created, ...prev]);
                    pushActivity({
                      title: `Created coupon ${created.code}`,
                      detail: created.description,
                      kind: 'system',
                    });
                  })
                  .catch((err) =>
                    setActionError(
                      err instanceof Error
                        ? err.message
                        : 'Failed to create coupon.',
                    ),
                  );
              }}
              onUpdateCoupon={(updated) => {
                void updateAdminCoupon(updated)
                  .then((saved) => {
                    setCoupons((prev) =>
                      prev.map((c) => (c.id === saved.id ? saved : c)),
                    );
                    pushActivity({
                      title: `Updated coupon ${saved.code}`,
                      detail: saved.description,
                      kind: 'system',
                    });
                  })
                  .catch((err) =>
                    setActionError(
                      err instanceof Error
                        ? err.message
                        : 'Failed to update coupon.',
                    ),
                  );
              }}
              onToggleCoupon={(couponId) => {
                const target = coupons.find((c) => c.id === couponId);
                if (!target) return;
                void toggleAdminCoupon(couponId, !target.isActive)
                  .then((saved) => {
                    setCoupons((prev) =>
                      prev.map((c) => (c.id === saved.id ? saved : c)),
                    );
                  })
                  .catch((err) =>
                    setActionError(
                      err instanceof Error
                        ? err.message
                        : 'Failed to toggle coupon.',
                    ),
                  );
              }}
              onDeleteCoupon={(couponId) => {
                void deleteAdminCoupon(couponId)
                  .then(() => {
                    setCoupons((prev) => prev.filter((c) => c.id !== couponId));
                  })
                  .catch((err) =>
                    setActionError(
                      err instanceof Error
                        ? err.message
                        : 'Failed to delete coupon.',
                    ),
                  );
              }}
            />
          )}

          {currentSection === 'shipments' && (
            <AdminShipmentsView
              orders={orders}
              onSelectOrder={(order) => setSelectedOrderId(order.id)}
              onUpdateShipment={(params) => void handleUpdateShipment(params)}
            />
          )}

          {currentSection === 'notifications' && (
            <AdminNotificationsView
              notifications={notifications}
              onMarkRead={(id) => {
                void updateAdminNotification({ action: 'mark_read', id })
                  .then(() => {
                    setNotifications((prev) =>
                      prev.map((n) =>
                        n.id === id ? { ...n, unread: false } : n,
                      ),
                    );
                  })
                  .catch((err) =>
                    setActionError(
                      err instanceof Error
                        ? err.message
                        : 'Failed to update notification.',
                    ),
                  );
              }}
              onToggleUnread={(id) => {
                const target = notifications.find((n) => n.id === id);
                if (!target) return;
                const nextUnread = !target.unread;
                void updateAdminNotification({
                  action: 'toggle_unread',
                  id,
                  unread: nextUnread,
                })
                  .then(() => {
                    setNotifications((prev) =>
                      prev.map((n) =>
                        n.id === id ? { ...n, unread: nextUnread } : n,
                      ),
                    );
                  })
                  .catch((err) =>
                    setActionError(
                      err instanceof Error
                        ? err.message
                        : 'Failed to update notification.',
                    ),
                  );
              }}
              onMarkAllRead={() => {
                void updateAdminNotification({ action: 'mark_all_read' })
                  .then(() => {
                    setNotifications((prev) =>
                      prev.map((n) => ({ ...n, unread: false })),
                    );
                  })
                  .catch((err) =>
                    setActionError(
                      err instanceof Error
                        ? err.message
                        : 'Failed to update notifications.',
                    ),
                  );
              }}
              onOpenRelated={(section, orderId) => {
                onNavigateSection(section);
                if (orderId) {
                  setSelectedOrderId(orderId);
                }
              }}
            />
          )}

          {currentSection === 'reports' && (
            <AdminReportsView orders={orders} products={products} />
          )}

          {currentSection === 'settings' && (
            <AdminSettingsView
              settings={settings}
              onSaveSettings={(nextSettings) => {
                void saveAdminStoreSettings(nextSettings)
                  .then((saved) => {
                    setSettings(saved);
                    setServerStoreConfig(saved);
                    setServerDeliveryZones(
                      mapAdminZonesToOptions(saved.deliveryZones),
                    );
                    pushActivity({
                      title: 'Saved store settings to Supabase',
                      detail:
                        'Store profile, payment options, wallet account details, and delivery tariffs updated.',
                      kind: 'system',
                    });
                  })
                  .catch((err) =>
                    setActionError(
                      err instanceof Error
                        ? err.message
                        : 'Failed to save store settings.',
                    ),
                  );
              }}
            />
          )}
        </main>
      </div>

      {/* Complete Order Details Drawer */}
      <AdminOrderDetailModal
        order={selectedOrder}
        onClose={() => setSelectedOrderId(null)}
        onUpdateDemoOrder={(orderId, patch) =>
          void handleUpdateOrder(orderId, patch)
        }
      />
    </div>
  );
}
