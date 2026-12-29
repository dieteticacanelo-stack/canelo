import { ShoppingCart } from "lucide-react";
import CategoryCards from "./components/CategoryCards";
import ProductTile from "./components/ProductTile";
import ProductPage from "./components/ProductPage";
import StoreMap from "./components/StoreMap";
import { productHref } from "./utils/productPage";
import { normText, productBrand } from "./utils/productBrand";
import { fetchBrandOverrides } from "./api/productInfo";
import BrandFilter from "./components/BrandFilter";
import StoreFiltersEditor from "./components/StoreFiltersEditor";
import AnnouncementIssues from "./components/AnnouncementIssues";
import { checkAnnouncements } from "./utils/announcementCheck";
import { maxAllowed, stockLimitFields } from "./utils/cartStock";
import { fetchCheckoutConfig } from "./api/checkout";
import { findFilter, productInFilter } from "./utils/storeFilters";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import AdminPanel from "./components/AdminPanel";
import { getPromoStateForProduct } from "./components/AdminPromoTools";
import ProductCard from "./components/ProductCard";
import BannerCarousel from "./components/BannerCarousel";
import BannersEditor from "./components/BannersEditor";
import WhatsAppFloat from "./components/WhatsAppFloat";
import { storePhone } from "./utils/storePhone";
import HolidayEditor from "./components/HolidayEditor";
import GranolaLineCard from "./components/GranolaLineCard";
import FlavorLineCard from "./components/FlavorLineCard";
import FlavorPickerPanel from "./components/FlavorPickerPanel";
import SystemSyncPanel from "./components/SystemSyncPanel";
import SecurityPanel from "./components/SecurityPanel";
import AdminRecovery from "./components/AdminRecovery";
import AnnouncementBar from "./components/AnnouncementBar";
import AnnouncementsEditor from "./components/AnnouncementsEditor";
import SiteNav from "./components/SiteNav";
import ContentPage from "./components/ContentPage";
import ArrepentimientoPage from "./components/ArrepentimientoPage";
import OrderStatusPage from "./components/OrderStatusPage";
import OrderMessageEditor from "./components/OrderMessageEditor";
import SiteContentEditor from "./components/SiteContentEditor";
import ShippingEditor from "./components/ShippingEditor";
import AlertsPanel from "./components/AlertsPanel";
import { useHashRoute } from "./hooks/useHashRoute";
import { DEFAULT_SITE, giftTagsById, productHasOffer, sanitizeSite } from "./utils/siteContent";
import CartAddToast from "./components/CartAddToast";
import CartDrawer from "./components/CartDrawer";
import ExitConfirmDialog from "./components/ExitConfirmDialog";
import SiteFooter from "./components/SiteFooter";
import GoogleReviews from "./components/GoogleReviews";
import { useCart } from "./context/CartContext";
import useBodyScrollLock from "./hooks/useBodyScrollLock";
import useBrowserBackNavigation from "./hooks/useBrowserBackNavigation";
import { fetchCatalogFromApi } from "./api/catalog";
import { applySyncState } from "./utils/applySyncState";
import { clearCatalogLocalStorage } from "./utils/catalogCategories";
import { buildDisplayCategoryOrder } from "./utils/buildDisplayCategoryOrder";
import {
  clearAdminToken,
  getAdminToken,
  loginAdmin,
  setAdminToken,
  verifyAdminSession,
} from "./api/adminAuth";
import {
  createCategory as createCategoryApi,
  createProduct as createProductApi,
  deleteCategory as deleteCategoryApi,
  deleteProduct as deleteProductApi,
  renameCategory as renameCategoryApi,
  reorderShelfCategories as reorderShelfCategoriesApi,
  updateProduct as updateProductApi,
} from "./api/adminCatalog";
import initialProducts from "./data/products.json";
import {
  GLUTEN_FREE_FILTER_CATEGORY,
  KETO_FILTER_CATEGORY,
  VEGAN_FILTER_CATEGORY,
  getProductCategoryOptions,
  isGlutenFreeFilterCategory,
  isKetoFilterCategory,
  isShelfCategory,
  isStoreFilterCategory,
  isVeganFilterCategory,
} from "./utils/productCategories";
import { flavorLineShowsPresentationsOnCard } from "./utils/mixFrutosSecosShelf";
import {
  DEFAULT_PRODUCT_IMAGE,
  PRODUCT_TYPE_FLAVORED,
  PRODUCT_TYPE_FLAVOR_LINE,
  productHasFlavorVariants,
  sanitizePresentations,
  sanitizeProducts,
  sanitizeShelfNote,
  sanitizeVariants,
} from "./utils/sanitizeCatalog";
import {
  createDefaultNewProductPresentations,
  createDefaultNewProductVariant,
  createDefaultNewProductVariants,
} from "./utils/adminNewProductDefaults";
import { validateAdminNewProduct } from "./utils/validateAdminNewProduct";
import {
  buildPromoPresentationUpdates,
  resolvePromoPresentationLabel,
  validatePromoDiscountInput,
} from "./utils/adminPromo";
import { CART_ADD_TOAST_MESSAGE, CART_NO_MORE_STOCK_MESSAGE } from "./utils/cartAddToast";
import { createTimedNotice } from "./utils/timedNotice";
import { describeOptimization, optimizeImageFile } from "./utils/optimizeImage";
import { buildAdminNewProduct } from "./utils/buildAdminNewProduct";
import {
  dismissPreviousCartOffer,
  loadPreviousCartOffer,
  savePreviousCart,
} from "./utils/previousCartStorage";

const CATEGORIES_STORAGE_KEY = "canelo.categories";
const PRODUCTS_STORAGE_KEY = "canelo.products";
const PRODUCTS_VERSION_STORAGE_KEY = "canelo.products-version";
const PRODUCTS_DATA_VERSION = 16;
const ADMIN_SESSION_STORAGE_KEY = "canelo.admin-session";

// Pestañas de Gestión (opción A)
// Categorías que se listan abajo en el inicio (arriba, en "Categorías", están todas)
const HOME_SECTION_CATEGORIES = ["Granolas", "Suplementos", "Frutos secos y deshidratados", "Ghee"];

const GESTION_TABS = [
  { id: "hoy", icon: "🔔", label: "Hoy" },
  { id: "pedidos", icon: "🧾", label: "Pedidos" },
  { id: "productos", icon: "📦", label: "Productos" },
  { id: "tienda", icon: "🛒", label: "Tienda web" },
  { id: "fiestas", icon: "🎞️", label: "Banners y fiestas" },
  { id: "sistema", icon: "🖥️", label: "Sistema del local" },
];
const ENABLE_REMOTE_ADMIN_WRITES = import.meta.env.VITE_ENABLE_REMOTE_ADMIN_WRITES !== "false";

const DEFAULT_CATEGORIES = [
  GLUTEN_FREE_FILTER_CATEGORY,
  "Granolas",
  KETO_FILTER_CATEGORY,
  "Frutos secos",
  "Semillas",
  "Avenas/Arroz/Harinas",
  "Cereales",
  "Pastas de mani",
  "Maní suelto",
  "Miel/Polen",
  "Ghee",
  "Barritas",
  "Combos",
  "Varios",
  "Aceite de coco",
  "Veganos",
  "Congelados"
];

const normalizeCategoryName = (value) => value.trim().replace(/\s+/g, " ");
const normalizeCategoryLabel = (value) => {
  const normalizedValue = normalizeCategoryName(value || "");
  return normalizedValue.toLowerCase() === "ceriales" ? "Cereales" : normalizedValue;
};
const normalizePriceValue = (value) => Number(String(value).replace(",", "."));
const slugify = (value) =>
  value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

// cuánto coincide un producto con la búsqueda: 0 = todas las palabras en el nombre, 1 = nombre o marca, 2 = solo por la categoría
// el producto está en esa categoría (la principal o una de las "otras categorías")
function inCategory(product, category) {
  return product?.category === category || (Array.isArray(product?.extraCategories) && product.extraCategories.includes(category));
}

function searchScore(product, words) {
  const name = normText(product?.name ?? "");
  const nameBrand = normText(`${product?.name ?? ""} ${product?.brand ?? ""}`);
  if (words.every((w) => name.includes(w))) return 0;
  if (words.every((w) => nameBrand.includes(w))) return 1;
  return 2;
}

function loadStoredData(storageKey, fallback) {
  if (typeof window === "undefined") return fallback;
  const storedValue = window.localStorage.getItem(storageKey);
  if (!storedValue) return fallback;

  try {
    return JSON.parse(storedValue);
  } catch {
    return fallback;
  }
}

export default function App() {
  const [isCartOpen, setCartOpen] = useState(false);
  const [isNavOpen, setIsNavOpen] = useState(false);
  const [isCartBadgeBumping, setIsCartBadgeBumping] = useState(false);
  const prevTotalItemsRef = useRef(0);
  const {
    items,
    totals,
    addItem,
    addFlavorLineItem,
    setQuantity,
    removeItem,
    clearCart,
    restoreItems,
    reconcileWithCatalog,
  } = useCart();
  const [activeFlavorLine, setActiveFlavorLine] = useState(null);
  const [isFlavorPickerOpen, setFlavorPickerOpen] = useState(false);
  const [linePresentationById, setLinePresentationById] = useState({});

  const getLinePresentationLabel = useCallback(
    (line) => {
      if (!line?.presentations?.length) return "";
      const stored = linePresentationById[line.id];
      if (stored && line.presentations.some((presentation) => presentation.label === stored)) {
        return stored;
      }
      return line.presentations[0].label;
    },
    [linePresentationById]
  );

  const setLinePresentationLabel = useCallback((lineId, label) => {
    setLinePresentationById((current) => ({ ...current, [lineId]: label }));
  }, []);
  const [cartReconcileNotice, setCartReconcileNotice] = useState("");
  const [cartAddToastMessage, setCartAddToastMessage] = useState("");
  const cartAddNoticeRef = useRef(null);

  useEffect(() => {
    cartAddNoticeRef.current = createTimedNotice({
      onShow: setCartAddToastMessage,
      onHide: () => setCartAddToastMessage(""),
    });

    return () => {
      cartAddNoticeRef.current?.cancel();
    };
  }, []);

  // Si el sistema avisa "¡Últimas N unidades!", no se pueden cargar más que esas
  const noMoreStock = useCallback(
    (key, limits) => {
      const current = items.find((i) => i.key === key)?.quantity ?? 0;
      return maxAllowed(items, { key, ...limits }) <= current;
    },
    [items]
  );

  const handleAddToCart = useCallback(
    (product, presentation, quantity = 1) => {
      if (noMoreStock(`${product.id}-${presentation.label}`, stockLimitFields(presentation))) {
        cartAddNoticeRef.current?.show(CART_NO_MORE_STOCK_MESSAGE);
        return;
      }
      addItem(product, presentation, quantity);
      cartAddNoticeRef.current?.show(CART_ADD_TOAST_MESSAGE);
    },
    [addItem, noMoreStock]
  );

  const handleOpenFlavorPicker = useCallback((line) => {
    setActiveFlavorLine(line);
    setFlavorPickerOpen(true);
  }, []);

  const handleCloseFlavorPicker = useCallback(() => {
    setFlavorPickerOpen(false);
    setActiveFlavorLine(null);
  }, []);

  const handleAddFlavorLineToCart = useCallback(
    (line, variant, presentation, quantity = 1) => {
      const limits = stockLimitFields(presentation, variant, `${line.id}-${presentation.label}`);
      if (noMoreStock(`${variant.id}-${presentation.label}`, limits)) {
        cartAddNoticeRef.current?.show(CART_NO_MORE_STOCK_MESSAGE);
        return;
      }
      addFlavorLineItem(line, variant, presentation, quantity);
      cartAddNoticeRef.current?.show(CART_ADD_TOAST_MESSAGE);
    },
    [addFlavorLineItem, noMoreStock]
  );

  useEffect(() => {
    if (totals.totalItems > prevTotalItemsRef.current) {
      setIsCartBadgeBumping(false);
      const frameId = requestAnimationFrame(() => setIsCartBadgeBumping(true));
      const timeoutId = window.setTimeout(() => setIsCartBadgeBumping(false), 500);
      prevTotalItemsRef.current = totals.totalItems;
      return () => {
        cancelAnimationFrame(frameId);
        window.clearTimeout(timeoutId);
      };
    }
    prevTotalItemsRef.current = totals.totalItems;
  }, [totals.totalItems]);
  const [products, setProducts] = useState([]);
  const [syncLinks, setSyncLinks] = useState([]);
  const [announcements, setAnnouncements] = useState([]);
  // Gestión: revisar que la barra de novedades diga lo mismo que cobra la tienda
  const [storeCheckConfig, setStoreCheckConfig] = useState(null);
  const [announcementsEditorSignal, setAnnouncementsEditorSignal] = useState(0);
  const [dismissedAnnouncementChecks, setDismissedAnnouncementChecks] = useState(() => {
    try {
      return JSON.parse(window.localStorage.getItem("canelo.avisos-barra-ok") || "[]");
    } catch {
      return [];
    }
  });
  const [site, setSite] = useState(() => sanitizeSite(DEFAULT_SITE));
  const giftTags = useMemo(() => giftTagsById(site), [site]);
  const whatsappPhone = useMemo(() => storePhone(site), [site]);
  const [storeClosed, setStoreClosed] = useState(null); // modo emergencia: tienda cerrada
  const route = useHashRoute();
  // Catálogo que ve el cliente: aplica stock / NP / ofertas del sistema del local.
  // Marcas: las de Gestión o, si no, las que dice el nombre (para el buscador por marca)
  const [brandOverrides, setBrandOverrides] = useState({});
  useEffect(() => {
    let cancelled = false;
    fetchBrandOverrides().then((b) => !cancelled && setBrandOverrides(b));
    const onBrand = (e) =>
      setBrandOverrides((prev) => {
        const next = { ...prev };
        if (e.detail.brand === null || e.detail.brand === undefined) delete next[e.detail.id];
        else next[e.detail.id] = e.detail.brand;
        return next;
      });
    window.addEventListener("canelo:brand", onBrand);
    return () => {
      cancelled = true;
      window.removeEventListener("canelo:brand", onBrand);
    };
  }, []);
  const catalogProducts = useMemo(
    () => applySyncState(products, syncLinks).map((p) => ({ ...p, brand: productBrand(p, brandOverrides) })),
    [products, syncLinks, brandOverrides]
  );
  const [selectedBrand, setSelectedBrand] = useState("");
  // búsqueda que queda pendiente al volver al inicio (por ejemplo, tocando la marca en la ficha)
  const pendingSearchRef = useRef(null);
  const [categoryRows, setCategoryRows] = useState([]);
  const [newCategory, setNewCategory] = useState("");
  const [categoryAdminError, setCategoryAdminError] = useState("");
  const [editingCategory, setEditingCategory] = useState(null);
  const [editingCategoryValue, setEditingCategoryValue] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("Todas");
  const [categorySearch, setCategorySearch] = useState("");
  const [selectedProductId, setSelectedProductId] = useState(null);
  const [adminPasswordInput, setAdminPasswordInput] = useState("");
  const [adminUserInput, setAdminUserInput] = useState("");
  const [adminRecovering, setAdminRecovering] = useState(false);
  const [adminInfo, setAdminInfo] = useState("");
  const [adminError, setAdminError] = useState("");
  const [isAdminLoginPending, setIsAdminLoginPending] = useState(false);
  const [isAdmin, setIsAdmin] = useState(() =>
    loadStoredData(ADMIN_SESSION_STORAGE_KEY, false)
  );
  // Al recargar la página, si estabas en Gestión volvés a Gestión (y a la misma pestaña)
  const [activeView, setActiveView] = useState(() => {
    try {
      return loadStoredData(ADMIN_SESSION_STORAGE_KEY, false) && window.sessionStorage.getItem("canelo.vista") === "gestion"
        ? "gestion"
        : "catalogo";
    } catch {
      return "catalogo";
    }
  });
  const [gestionTab, setGestionTab] = useState(() => {
    try {
      const saved = window.sessionStorage.getItem("canelo.gestion-tab");
      return GESTION_TABS.some((t) => t.id === saved) ? saved : "hoy";
    } catch {
      return "hoy";
    }
  });
  useEffect(() => {
    try {
      window.sessionStorage.setItem("canelo.vista", activeView);
      window.sessionStorage.setItem("canelo.gestion-tab", gestionTab);
    } catch {
      // sin almacenamiento: no pasa nada, solo no se recuerda
    }
  }, [activeView, gestionTab]);

  useEffect(() => {
    if (!isAdmin || activeView !== "gestion") return;
    let cancelled = false;
    fetchCheckoutConfig().then((cfg) => {
      if (!cancelled && cfg) setStoreCheckConfig(cfg);
    });
    return () => {
      cancelled = true;
    };
  }, [isAdmin, activeView, gestionTab, announcements]);

  const announcementChecks = useMemo(
    () => checkAnnouncements(announcements, storeCheckConfig, dismissedAnnouncementChecks),
    [announcements, storeCheckConfig, dismissedAnnouncementChecks]
  );
  const announcementIssueCount = announcementChecks.filter((r) => !r.ok && !r.dismissed).length;
  const dismissAnnouncementCheck = (text) =>
    setDismissedAnnouncementChecks((prev) => {
      const next = [...new Set([...prev, text])].slice(-30);
      try {
        window.localStorage.setItem("canelo.avisos-barra-ok", JSON.stringify(next));
      } catch {
        /* sin almacenamiento */
      }
      return next;
    });
  const [isAdminModalOpen, setIsAdminModalOpen] = useState(false);
  const [expandedAdminCategories, setExpandedAdminCategories] = useState(() => new Set());
  const [isCategoryToolsOpen, setIsCategoryToolsOpen] = useState(false);
  const [isAddProductOpen, setIsAddProductOpen] = useState(false);
  const [isPromoToolsOpen, setIsPromoToolsOpen] = useState(false);
  const [promoProductId, setPromoProductId] = useState(null);
  const [promoSearchValue, setPromoSearchValue] = useState("");
  const [promoSearchOpen, setPromoSearchOpen] = useState(false);
  const [promoPresentationLabel, setPromoPresentationLabel] = useState("");
  const [promoDiscountValue, setPromoDiscountValue] = useState("");
  const [promoAdminError, setPromoAdminError] = useState("");
  const [promoSuccessMessage, setPromoSuccessMessage] = useState("");
  const [newProductName, setNewProductName] = useState("");
  const [newProductShelfNote, setNewProductShelfNote] = useState("");
  const [newProductCategory, setNewProductCategory] = useState("Sin tacc");
  const [newProductPresentations, setNewProductPresentations] = useState(
    createDefaultNewProductPresentations
  );
  const [newProductVariants, setNewProductVariants] = useState([]);
  const [newProductIsVegan, setNewProductIsVegan] = useState(false);
  const [newProductIsKeto, setNewProductIsKeto] = useState(false);
  const [newProductIsGlutenFree, setNewProductIsGlutenFree] = useState(false);
  const [newProductImage, setNewProductImage] = useState("");
  const [newProductType, setNewProductType] = useState("simple");
  const [productAdminError, setProductAdminError] = useState("");
  const [imageNotice, setImageNotice] = useState("");
  const [syncFocus, setSyncFocus] = useState(null);
  const [alertsRefreshKey, setAlertsRefreshKey] = useState(0);
  const bumpAlerts = () => setAlertsRefreshKey((k) => k + 1);
  useEffect(() => {
    if (!imageNotice || imageNotice.endsWith("…")) return undefined;
    const id = setTimeout(() => setImageNotice(""), 5000);
    return () => clearTimeout(id);
  }, [imageNotice]);
  const [adminPendingAction, setAdminPendingAction] = useState("");
  const [isCatalogApiAvailable, setIsCatalogApiAvailable] = useState(false);
  const [catalogLoadStatus, setCatalogLoadStatus] = useState("loading");
  const [isCatalogRefreshing, setIsCatalogRefreshing] = useState(false);
  const [editingProductId, setEditingProductId] = useState(null);
  const [editingProductDraft, setEditingProductDraft] = useState(null);

  const isProductEditModalOpen = Boolean(editingProductId && editingProductDraft);
  const [isExitConfirmOpen, setExitConfirmOpen] = useState(false);
  const [previousCartOfferVersion, setPreviousCartOfferVersion] = useState(0);
  useBodyScrollLock(
    isCartOpen ||
      isFlavorPickerOpen ||
      isAdminModalOpen ||
      isProductEditModalOpen ||
      isExitConfirmOpen
  );

  const previousCartOffer = useMemo(() => {
    if (items.length > 0) {
      return null;
    }

    return loadPreviousCartOffer();
  }, [items.length, previousCartOfferVersion, isCartOpen]);

  const handleSavePreviousCart = useCallback((cartItems) => {
    savePreviousCart(cartItems);
    setPreviousCartOfferVersion((version) => version + 1);
  }, []);

  const handleDismissPreviousCart = useCallback(() => {
    dismissPreviousCartOffer();
    setPreviousCartOfferVersion((version) => version + 1);
  }, []);

  const handleRestorePreviousCart = useCallback(() => {
    const offer = loadPreviousCartOffer();
    if (!offer?.items?.length) {
      return;
    }

    restoreItems(offer.items);
  }, [restoreItems]);

  const handleCloseNavigationLayer = useCallback(
    (layer) => {
      if (layer === "cart") {
        setCartOpen(false);
        return;
      }

      if (layer === "flavorPicker") {
        handleCloseFlavorPicker();
        return;
      }

      if (layer === "adminLogin") {
        setIsAdminModalOpen(false);
        return;
      }

      if (layer === "productEdit") {
        setEditingProductId(null);
        setEditingProductDraft(null);
        setProductAdminError("");
      }
    },
    [handleCloseFlavorPicker]
  );

  const handleSwitchToCatalogo = useCallback(() => {
    setActiveView("catalogo");
  }, []);

  const handleRequestExitConfirm = useCallback(() => {
    setExitConfirmOpen(true);
  }, []);

  const handleStayOnSite = useCallback(() => {
    setExitConfirmOpen(false);
  }, []);

  const handleLeaveSite = useCallback(() => {
    setExitConfirmOpen(false);
    window.history.back();
  }, []);

  useBrowserBackNavigation({
    layers: {
      productEdit: isProductEditModalOpen,
      adminLogin: isAdminModalOpen,
      flavorPicker: isFlavorPickerOpen,
      cart: isCartOpen,
    },
    isAdmin,
    activeView,
    cartItemCount: totals.totalItems,
    onCloseLayer: handleCloseNavigationLayer,
    onSwitchToCatalogo: handleSwitchToCatalogo,
    onConfirmExit: handleRequestExitConfirm,
  });

  const newProductDraftId = useMemo(
    () => slugify(newProductName.trim()) || "producto-nuevo",
    [newProductName]
  );

  useEffect(() => {
    if (!productHasFlavorVariants(newProductType)) {
      setNewProductVariants([]);
      return;
    }
    setNewProductVariants((current) =>
      current.length
        ? current
        : createDefaultNewProductVariants(
            newProductDraftId,
            newProductImage.trim() || DEFAULT_PRODUCT_IMAGE
          )
    );
  }, [newProductDraftId, newProductImage, newProductType]);

  const applyOfflineCatalog = useCallback(() => {
    const fallbackProducts = sanitizeProducts(initialProducts);
    setProducts(fallbackProducts);
    setCategoryRows([]);
    return fallbackProducts.length > 0;
  }, []);

  const mergeApiCatalogInState = useCallback(({ categories: apiCategories, products: apiProducts, syncLinks: apiSyncLinks, announcements: apiAnnouncements, site: apiSite, maintenance: apiMaintenance }) => {
    if (Array.isArray(apiAnnouncements)) setAnnouncements(apiAnnouncements);
    setStoreClosed(apiMaintenance?.on ? apiMaintenance : null);
    if (apiSite) setSite(sanitizeSite(apiSite));
    const sanitizedProducts = sanitizeProducts(apiProducts);
    setProducts(sanitizedProducts);
    setSyncLinks(Array.isArray(apiSyncLinks) ? apiSyncLinks : []);
    setCategoryRows(apiCategories);
    return sanitizedProducts.length > 0 || apiCategories.length > 0;
  }, []);

  const refreshCatalogFromApi = useCallback(
    async ({ showRefreshing = false, background = false } = {}) => {
      if (showRefreshing) {
        setIsCatalogRefreshing(true);
      }

      try {
        const apiCatalog = await fetchCatalogFromApi();
        const hasData = mergeApiCatalogInState(apiCatalog);
        setIsCatalogApiAvailable(true);
        setCatalogLoadStatus("ready");
        clearCatalogLocalStorage();
        window.localStorage.setItem(
          PRODUCTS_VERSION_STORAGE_KEY,
          JSON.stringify(PRODUCTS_DATA_VERSION)
        );
        return hasData;
      } catch {
        // en una actualización en segundo plano, si falla internet dejamos lo que ya se ve
        if (background) return false;
        setIsCatalogApiAvailable(false);
        setCatalogLoadStatus("offline");
        const hasData = applyOfflineCatalog();
        return hasData;
      } finally {
        if (showRefreshing) {
          setIsCatalogRefreshing(false);
        }
      }
    },
    [applyOfflineCatalog, mergeApiCatalogInState]
  );

  useEffect(() => {
    const storedVersion = loadStoredData(PRODUCTS_VERSION_STORAGE_KEY, 0);
    if (storedVersion !== PRODUCTS_DATA_VERSION) {
      clearCatalogLocalStorage();
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      setCatalogLoadStatus("loading");
      await refreshCatalogFromApi();
    })();

    return () => {
      cancelled = true;
    };
  }, [refreshCatalogFromApi]);

  // Mantener la tienda al día mientras el cliente la tiene abierta:
  // cada 90 segundos y cada vez que vuelve a la pestaña (no en modo admin, para no pisar ediciones).
  useEffect(() => {
    if (isAdmin) return undefined;
    let lastRefresh = Date.now();
    const refresh = () => {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - lastRefresh < 20_000) return;
      lastRefresh = Date.now();
      refreshCatalogFromApi({ background: true });
    };
    const interval = window.setInterval(refresh, 45_000);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [isAdmin, refreshCatalogFromApi]);

  useEffect(() => {
    setProducts((currentProducts) => {
      const sanitizedProducts = sanitizeProducts(currentProducts);
      const hasNameChanges = sanitizedProducts.some((product) => {
        const currentProduct = currentProducts.find((item) => item.id === product.id);
        return currentProduct && currentProduct.name !== product.name;
      });
      return hasNameChanges ? sanitizedProducts : currentProducts;
    });
  }, []);

  useEffect(() => {
    if (isCatalogApiAvailable) return;
    window.localStorage.setItem(CATEGORIES_STORAGE_KEY, JSON.stringify(categoryRows));
  }, [categoryRows, isCatalogApiAvailable]);

  useEffect(() => {
    if (isCatalogApiAvailable) return;
    window.localStorage.setItem(PRODUCTS_STORAGE_KEY, JSON.stringify(products));
    window.localStorage.setItem(
      PRODUCTS_VERSION_STORAGE_KEY,
      JSON.stringify(PRODUCTS_DATA_VERSION)
    );
  }, [products, isCatalogApiAvailable]);

  useEffect(() => {
    window.localStorage.setItem(ADMIN_SESSION_STORAGE_KEY, JSON.stringify(isAdmin));
  }, [isAdmin]);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      if (!isAdmin) {
        clearAdminToken();
        return;
      }

      const isValid = await verifyAdminSession();
      if (cancelled) return;

      if (!isValid) {
        setIsAdmin(false);
        setActiveView("catalogo");
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isAdmin]);

  const allCategories = useMemo(
    () =>
      buildDisplayCategoryOrder({
        apiCategories: categoryRows,
        products,
        fallbackOrder: DEFAULT_CATEGORIES,
      }),
    [categoryRows, products]
  );

  // Filtros de tienda (Gestión → Productos → Filtros de tienda)
  const storeFilters = useMemo(() => site.filters ?? [], [site]);

  const storeFilterCategories = useMemo(
    () => allCategories.filter((category) => isStoreFilterCategory(category)),
    [allCategories]
  );

  const shelfCategories = useMemo(
    () => allCategories.filter((category) => isShelfCategory(category)),
    [allCategories]
  );

  const productCategoryOptions = useMemo(
    () => getProductCategoryOptions(allCategories),
    [allCategories]
  );

  // Menú: #/categoria/<nombre> elige la categoría; #/ vuelve a "Todas"
  // Lo que el cliente tenía elegido en cada página (categoría, búsqueda, marca), para devolvérselo al volver atrás
  const viewSnapshotsRef = useRef(new Map());
  useEffect(() => {
    if (route.kind === "product") return;
    viewSnapshotsRef.current.set(route.viewId, { selectedCategory, categorySearch, selectedBrand });
  }, [route.viewId, route.kind, selectedCategory, categorySearch, selectedBrand]);

  useEffect(() => {
    const snap = route.isTraverse ? viewSnapshotsRef.current.get(route.viewId) : null;
    if (snap && (route.kind === "home" || route.kind === "category")) {
      setSelectedProductId(null);
      setSelectedCategory(snap.selectedCategory);
      setCategorySearch(snap.categorySearch);
      if (snap.selectedCategory !== selectedCategory) restoreBrandRef.current = snap.selectedBrand;
      setSelectedBrand(snap.selectedBrand);
      return;
    }
    if (route.kind === "category") {
      setSelectedProductId(null);
      setSelectedCategory(route.category);
      setCategorySearch("");
    } else if (route.kind === "home" || route.kind === "offers") {
      setSelectedProductId(null);
      setSelectedCategory("Todas");
      setCategorySearch(route.kind === "home" ? pendingSearchRef.current ?? "" : "");
      pendingSearchRef.current = null;
    }
  }, [route]);

  useEffect(() => {
    if (selectedCategory !== "Todas" && !allCategories.includes(selectedCategory) && !findFilter(storeFilters, selectedCategory)) {
      setSelectedCategory("Todas");
      setCategorySearch("");
    }
  }, [allCategories, selectedCategory, storeFilters]);

  useEffect(() => {
    if (!items.length) {
      setCartReconcileNotice("");
      return;
    }

    const { removedCount, updatedCount } = reconcileWithCatalog(catalogProducts);
    if (removedCount > 0) {
      setCartReconcileNotice(
        removedCount === 1
          ? "Quitamos 1 producto del carrito porque se quedó sin stock o ya no está disponible."
          : `Quitamos ${removedCount} productos del carrito porque se quedaron sin stock o ya no están disponibles.`
      );
      return;
    }

    if (updatedCount > 0) {
      setCartReconcileNotice("Actualizamos precios en tu carrito según el catálogo vigente.");
      return;
    }

    setCartReconcileNotice("");
  }, [catalogProducts, reconcileWithCatalog]);

  const visibleProducts = useMemo(() => {
    if (selectedProductId) {
      const product = catalogProducts.find((item) => item.id === selectedProductId);
      return product ? [product] : [];
    }

    let filtered = catalogProducts;

    if (route.kind === "offers") {
      filtered = filtered.filter(productHasOffer);
    }

    const selectedFilter = selectedCategory !== "Todas" ? findFilter(storeFilters, selectedCategory) : null;
    if (selectedFilter) {
      filtered = filtered.filter((product) => productInFilter(product, selectedFilter));
    } else if (selectedCategory !== "Todas") {
      if (isVeganFilterCategory(selectedCategory)) {
        filtered = filtered.filter((product) => product.isVegan);
      } else if (isGlutenFreeFilterCategory(selectedCategory)) {
        filtered = filtered.filter((product) => product.isGlutenFree);
      } else if (isKetoFilterCategory(selectedCategory)) {
        filtered = filtered.filter((product) => product.isKeto);
      } else {
        filtered = filtered.filter((product) => inCategory(product, selectedCategory));
      }
    }

    // busca en nombre, categoría y marca (sin importar tildes ni mayúsculas)
    const normalizedSearch = normText(categorySearch);
    if (normalizedSearch) {
      const words = normalizedSearch.split(/\s+/);
      filtered = filtered.filter((product) => {
        const hay = normText(`${product.name} ${product.category} ${product.brand ?? ""}`);
        return words.every((w) => hay.includes(w));
      });
      // primero los que lo tienen en el NOMBRE (ej. "yogur" → el yogurt), después marca y al final los que solo coinciden por la categoría
      filtered = filtered
        .map((product, i) => ({ product, i, score: searchScore(product, words) }))
        .sort((a, b) => a.score - b.score || a.i - b.i)
        .map((x) => x.product);
    }

    if (selectedBrand && selectedCategory !== "Todas") {
      filtered = filtered.filter((product) => product.brand === selectedBrand);
    }

    return filtered;
  }, [catalogProducts, selectedCategory, selectedProductId, categorySearch, route, storeFilters, selectedBrand]);

  // marcas de la categoría elegida (para los botones "Marca")
  const categoryBrands = useMemo(() => {
    if (selectedCategory === "Todas") return [];
    const filter = findFilter(storeFilters, selectedCategory);
    const counts = new Map();
    for (const p of catalogProducts) {
      const inCat = filter ? productInFilter(p, filter) : inCategory(p, selectedCategory);
      if (inCat && p.brand) counts.set(p.brand, (counts.get(p.brand) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "es"));
  }, [catalogProducts, selectedCategory, storeFilters]);

  const restoreBrandRef = useRef(null);
  useEffect(() => {
    if (restoreBrandRef.current !== null) {
      restoreBrandRef.current = null;
      return;
    }
    setSelectedBrand("");
  }, [selectedCategory]);

  const searchBrand = useCallback((brand) => {
    setSelectedCategory("Todas");
    setSelectedProductId(null);
    if (window.location.hash && window.location.hash !== "#/" && window.location.hash !== "#") {
      pendingSearchRef.current = brand;
      window.location.hash = "#/";
    } else {
      setCategorySearch(brand);
    }
    requestAnimationFrame(() =>
      document.querySelector(".category-cards-section")?.scrollIntoView({ behavior: "smooth", block: "start" })
    );
  }, []);

  const sortCategoryEntries = useCallback(
    (entries) =>
      [...entries].sort(([categoryA], [categoryB]) => {
        const indexA = allCategories.indexOf(categoryA);
        const indexB = allCategories.indexOf(categoryB);

        if (indexA === -1 || indexB === -1) {
          return categoryA.localeCompare(categoryB, "es");
        }

        return indexA - indexB;
      }),
    [allCategories]
  );

  const groupedProducts = useMemo(() => {
    const grouped = visibleProducts.reduce((acc, product) => {
      // categoría elegida: los que están ahí como "otra categoría" se muestran junto con el resto
      const groupKey = selectedCategory !== "Todas" && product.category !== selectedCategory && inCategory(product, selectedCategory) ? selectedCategory : product.category;
      if (!acc[groupKey]) {
        acc[groupKey] = [];
      }
      acc[groupKey].push(product);
      return acc;
    }, {});

    const entries = sortCategoryEntries(Object.entries(grouped));
    const words = normText(categorySearch).split(/\s+/).filter(Boolean);
    if (!words.length) return entries;
    // con búsqueda: primero la categoría que tiene el producto que mejor coincide
    const best = (list) => Math.min(...list.map((p) => searchScore(p, words)));
    return entries
      .map((entry, i) => ({ entry, i, score: best(entry[1]) }))
      .sort((a, b) => a.score - b.score || a.i - b.i)
      .map((x) => x.entry);
  }, [sortCategoryEntries, visibleProducts, categorySearch, selectedCategory]);

  // Inicio sin categoría elegida: abajo se muestran solo algunas categorías (el resto, desde las tarjetas)
  const isHomeOverview = route.kind === "home" && selectedCategory === "Todas" && !categorySearch.trim() && !selectedProductId;
  const listedGroups = useMemo(() => {
    if (!isHomeOverview) return groupedProducts;
    const key = (v) => String(v ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
    const wanted = HOME_SECTION_CATEGORIES.map(key);
    const picked = groupedProducts.filter(([category]) => wanted.includes(key(category)));
    picked.sort((a, b) => wanted.indexOf(key(a[0])) - wanted.indexOf(key(b[0])));
    return picked.length ? picked : groupedProducts;
  }, [groupedProducts, isHomeOverview]);

  const openProduct = useCallback((product) => {
    window.location.hash = productHref(product.id);
  }, []);

  const adminGroupedProducts = useMemo(() => {
    const grouped = products.reduce((acc, product) => {
      if (!acc[product.category]) {
        acc[product.category] = [];
      }
      acc[product.category].push(product);
      return acc;
    }, {});

    return sortCategoryEntries(Object.entries(grouped));
  }, [products, sortCategoryEntries]);

  const expandAdminCategory = useCallback((category) => {
    if (!category) return;
    setExpandedAdminCategories((current) => new Set([...current, category]));
  }, []);

  const toggleAdminCategory = useCallback((category) => {
    setExpandedAdminCategories((current) => {
      const next = new Set(current);
      if (next.has(category)) {
        next.delete(category);
      } else {
        next.add(category);
      }
      return next;
    });
  }, []);

  const expandAllAdminCategories = useCallback(() => {
    setExpandedAdminCategories(new Set(adminGroupedProducts.map(([category]) => category)));
  }, [adminGroupedProducts]);

  const collapseAllAdminCategories = useCallback(() => {
    setExpandedAdminCategories(new Set());
  }, []);

  const promoProduct = useMemo(
    () => products.find((product) => product.id === promoProductId) ?? null,
    [products, promoProductId]
  );

  const promoSearchProducts = useMemo(() => {
    const normalizedSearch = promoSearchValue.trim().toLowerCase();
    const matches = normalizedSearch
      ? products.filter(
          (product) =>
            product.name.toLowerCase().includes(normalizedSearch) ||
            product.category.toLowerCase().includes(normalizedSearch)
        )
      : products;

    return matches.slice(0, 12);
  }, [products, promoSearchValue]);

  const promoSearchShowNoMatches =
    promoSearchValue.trim().length > 0 && promoSearchProducts.length === 0;

  const categoryProductCount = useMemo(() => {
    return catalogProducts.reduce((acc, product) => {
      const normalizedCategory = normalizeCategoryName(product.category || "Sin tacc");
      acc[normalizedCategory] = (acc[normalizedCategory] ?? 0) + 1;
      if (product.isVegan) {
        acc[VEGAN_FILTER_CATEGORY] = (acc[VEGAN_FILTER_CATEGORY] ?? 0) + 1;
      }
      if (product.isKeto) {
        acc[KETO_FILTER_CATEGORY] = (acc[KETO_FILTER_CATEGORY] ?? 0) + 1;
      }
      if (product.isGlutenFree && !isGlutenFreeFilterCategory(normalizedCategory)) {
        acc[GLUTEN_FREE_FILTER_CATEGORY] = (acc[GLUTEN_FREE_FILTER_CATEGORY] ?? 0) + 1;
      }
      for (const filter of storeFilters) {
        if (!filter.builtin && productInFilter(product, filter)) acc[filter.name] = (acc[filter.name] ?? 0) + 1;
      }
      return acc;
    }, {});
  }, [catalogProducts, storeFilters]);

  // Inicio: primero los filtros visibles (en el orden de Gestión), después las categorías
  const visibleCategoryChips = useMemo(() => {
    const filters = storeFilters
      .filter((f) => f.visible && (categoryProductCount[f.name] ?? 0) > 0)
      .map((f) => f.name);
    const shelves = allCategories.filter(
      (category) => !isStoreFilterCategory(category) && (categoryProductCount[category] ?? 0) > 0
    );
    return [...filters, ...shelves];
  }, [allCategories, categoryProductCount, storeFilters]);

  const ensureCatalogApiWritable = () => {
    if (!ENABLE_REMOTE_ADMIN_WRITES) {
      setCategoryAdminError("La gestión remota está desactivada en esta versión del frontend.");
      setProductAdminError("La gestión remota está desactivada en esta versión del frontend.");
      return false;
    }
    if (isCatalogApiAvailable) return true;
    setCategoryAdminError(
      "La API de catálogo no está disponible. Podés navegar el catálogo, pero la gestión está en modo solo lectura."
    );
    setProductAdminError(
      "La API de catálogo no está disponible. Podés navegar el catálogo, pero la gestión está en modo solo lectura."
    );
    return false;
  };

  const withAdminPendingAction = async (actionKey, task) => {
    setAdminPendingAction(actionKey);
    try {
      return await task();
    } finally {
      setAdminPendingAction("");
    }
  };

  const handleAddCategory = async (event) => {
    event.preventDefault();
    if (!ensureCatalogApiWritable()) return;
    const normalizedName = normalizeCategoryLabel(newCategory);
    if (!normalizedName) return;

    const alreadyExists = allCategories.some(
      (category) => category.toLowerCase() === normalizedName.toLowerCase()
    );

    if (alreadyExists) {
      setCategoryAdminError("Ya existe una categoría con ese nombre.");
      return;
    }

    setCategoryAdminError("");
    await withAdminPendingAction("add-category", async () => {
      await createCategoryApi(normalizedName);
      await refreshCatalogFromApi({ showRefreshing: true });
      setNewCategory("");
    }).catch((err) => {
      setCategoryAdminError(err?.message || "No se pudo crear la categoría.");
    });
  };

  const handleStartEditCategory = (category) => {
    setEditingCategory(category);
    setEditingCategoryValue(category);
  };

  const handleSaveCategory = async (previousCategory) => {
    if (!ensureCatalogApiWritable()) return;
    const normalizedName = normalizeCategoryLabel(editingCategoryValue);
    if (!normalizedName) return;

    const alreadyExists = allCategories.some(
      (category) =>
        category.toLowerCase() === normalizedName.toLowerCase() &&
        category.toLowerCase() !== previousCategory.toLowerCase()
    );

    if (alreadyExists) {
      setCategoryAdminError("Ya existe una categoría con ese nombre.");
      return;
    }

    setCategoryAdminError("");
    await withAdminPendingAction("rename-category", async () => {
      await renameCategoryApi(previousCategory, normalizedName);
      await refreshCatalogFromApi({ showRefreshing: true });
      if (selectedCategory === previousCategory) {
        setSelectedCategory(normalizedName);
      }
      setEditingCategory(null);
      setEditingCategoryValue("");
    }).catch((err) => {
      setCategoryAdminError(err?.message || "No se pudo renombrar la categoría.");
    });
  };

  const handleDeleteCategory = async (categoryToDelete) => {
    if (!ensureCatalogApiWritable()) return;
    const shouldDelete = window.confirm(
      `Se va a eliminar la categoría "${categoryToDelete}". Los productos pasarán a "Sin tacc".`
    );

    if (!shouldDelete) return;

    setCategoryAdminError("");
    await withAdminPendingAction("delete-category", async () => {
      await deleteCategoryApi(categoryToDelete);
      await refreshCatalogFromApi({ showRefreshing: true });
      if (selectedCategory === categoryToDelete) {
        setSelectedCategory("Todas");
      }
    }).catch((err) => {
      setCategoryAdminError(err?.message || "No se pudo eliminar la categoría.");
    });
  };

  const handleMoveShelfCategory = async (categoryName, delta) => {
    if (!ensureCatalogApiWritable()) return;

    const currentOrder = [...shelfCategories];
    const index = currentOrder.indexOf(categoryName);
    if (index < 0) return;

    const nextIndex = index + delta;
    if (nextIndex < 0 || nextIndex >= currentOrder.length) return;

    const nextOrder = [...currentOrder];
    [nextOrder[index], nextOrder[nextIndex]] = [nextOrder[nextIndex], nextOrder[index]];

    setCategoryAdminError("");
    await withAdminPendingAction("reorder-categories", async () => {
      await reorderShelfCategoriesApi(nextOrder);
      await refreshCatalogFromApi({ showRefreshing: true });
    }).catch((err) => {
      setCategoryAdminError(err?.message || "No se pudo guardar el orden de categorías.");
    });
  };

  // Achica la foto antes de guardarla (ver utils/optimizeImage.js) y avisa cuánto pesaba y cuánto quedó.
  const loadOptimizedImage = (file, apply) => {
    setImageNotice("Optimizando foto…");
    optimizeImageFile(file)
      .then((result) => {
        apply(result.dataUrl);
        setProductAdminError("");
        setImageNotice(describeOptimization(result));
      })
      .catch((err) => {
        setImageNotice("");
        setProductAdminError(err?.message || "No se pudo procesar la foto.");
      });
  };

  const handleNewProductImageFile = (event) => {
    const selectedFile = event.target.files?.[0];
    if (!selectedFile) return;

    loadOptimizedImage(selectedFile, (dataUrl) => setNewProductImage(dataUrl));
    event.target.value = "";
  };

  const handleNewProductPresentationChange = (index, field, value) => {
    setNewProductPresentations((current) =>
      current.map((presentation, presentationIndex) =>
        presentationIndex === index ? { ...presentation, [field]: value } : presentation
      )
    );
  };

  const handleAddNewProductPresentation = () => {
    setNewProductPresentations((current) => [...current, { label: "", price: "" }]);
  };

  const handleRemoveNewProductPresentation = (index) => {
    setNewProductPresentations((current) =>
      current.length === 1 ? current : current.filter((_, presentationIndex) => presentationIndex !== index)
    );
  };

  const handleNewProductVariantChange = (index, field, value) => {
    setNewProductVariants((current) =>
      current.map((variant, variantIndex) =>
        variantIndex === index ? { ...variant, [field]: value } : variant
      )
    );
  };

  const handleAddNewProductVariant = () => {
    setNewProductVariants((current) => [
      ...current,
      createDefaultNewProductVariant(
        newProductDraftId,
        newProductImage.trim() || DEFAULT_PRODUCT_IMAGE,
        current.length + 1
      ),
    ]);
  };

  const handleRemoveNewProductVariant = (index) => {
    setNewProductVariants((current) =>
      current.length === 1 ? current : current.filter((_, variantIndex) => variantIndex !== index)
    );
  };

  const handleNewProductVariantImageFile = (index, event) => {
    const selectedFile = event.target.files?.[0];
    if (!selectedFile) return;

    loadOptimizedImage(selectedFile, (dataUrl) =>
      setNewProductVariants((current) =>
        current.map((variant, variantIndex) =>
          variantIndex === index ? { ...variant, image: dataUrl } : variant
        )
      )
    );
    event.target.value = "";
  };

  const handleClearNewProductVariantImage = (index) => {
    setNewProductVariants((current) =>
      current.map((variant, variantIndex) =>
        variantIndex === index ? { ...variant, image: "" } : variant
      )
    );
  };

  const handleAddProduct = async () => {
    if (!ensureCatalogApiWritable()) return;

    const normalizedName = newProductName.trim();
    const normalizedCategory = normalizeCategoryName(newProductCategory || "");
    const categoryExists = allCategories.some(
      (category) => category.toLowerCase() === normalizedCategory.toLowerCase()
    );

    const validationError = validateAdminNewProduct({
      name: normalizedName,
      category: normalizedCategory,
      categoryExists,
      presentations: newProductPresentations,
      productType: newProductType,
      variants: newProductVariants,
    });

    if (validationError) {
      setProductAdminError(validationError);
      return;
    }

    const sanitizedPresentations = sanitizePresentations(
      newProductPresentations.map((presentation) => ({
        label: presentation.label.trim(),
        price: normalizePriceValue(presentation.price),
      }))
    );

    const hasFlavorVariants = productHasFlavorVariants(newProductType);
    const lineImage = newProductImage.trim() || DEFAULT_PRODUCT_IMAGE;
    const sanitizedVariants = hasFlavorVariants
      ? sanitizeVariants(
          newProductVariants.map((variant) => ({
            id: variant.id,
            label: variant.label,
            image: variant.image,
            description: variant.description,
            contents: String(variant.contentsText ?? "")
              .split("\n")
              .map((entry) => entry.trim())
              .filter(Boolean),
            isVegan: variant.isVegan,
            outOfStock: variant.outOfStock,
            prices: variant.prices,
          })),
          { defaultImage: lineImage, lineImage, productType: newProductType }
        )
      : [];

    const generatedBase = slugify(normalizedName) || "producto";
    const existingIds = new Set(products.map((product) => product.id));
    let generatedId = generatedBase;
    let suffix = 2;
    while (existingIds.has(generatedId)) {
      generatedId = `${generatedBase}-${suffix}`;
      suffix += 1;
    }

    const nextProduct = buildAdminNewProduct({
      id: generatedId,
      name: normalizedName,
      category: normalizedCategory,
      image: newProductImage.trim() || DEFAULT_PRODUCT_IMAGE,
      isVegan: newProductIsVegan,
      isKeto: newProductIsKeto,
      isGlutenFree:
        newProductIsGlutenFree || isGlutenFreeFilterCategory(normalizedCategory),
      presentations: sanitizedPresentations,
      productType: newProductType,
      shelfNote: newProductShelfNote,
      variants: sanitizedVariants,
    });

    await withAdminPendingAction("add-product", async () => {
      await createProductApi(nextProduct);
      await refreshCatalogFromApi({ showRefreshing: true });
      expandAdminCategory(normalizedCategory);
      setNewProductName("");
      setNewProductShelfNote("");
      setNewProductCategory("Sin tacc");
      setNewProductIsVegan(false);
      setNewProductIsKeto(false);
      setNewProductIsGlutenFree(false);
      setNewProductPresentations(createDefaultNewProductPresentations());
      setNewProductVariants([]);
      setNewProductImage("");
      setNewProductType("simple");
      setProductAdminError("");
    }).catch((err) => {
      setProductAdminError(err?.message || "No se pudo crear el producto.");
    });
  };

  const handleDeleteProduct = async (productId) => {
    if (!ensureCatalogApiWritable()) return;
    const targetProduct = products.find((product) => product.id === productId);
    if (!targetProduct) return;

    const shouldDelete = window.confirm(
      `Se va a eliminar el producto "${targetProduct.name}". Esta acción no se puede deshacer.`
    );
    if (!shouldDelete) return;

    await withAdminPendingAction("delete-product", async () => {
      await deleteProductApi(productId);
      await refreshCatalogFromApi({ showRefreshing: true });
      if (editingProductId === productId) {
        setEditingProductId(null);
        setEditingProductDraft(null);
      }
    }).catch((err) => {
      setProductAdminError(err?.message || "No se pudo eliminar el producto.");
    });
  };

  // Gestión → Productos: solo se mueven de categoría (el alta y la edición se hacen en el sistema)
  const handleMoveProductCategory = async (product, category) => {
    if (!ensureCatalogApiWritable()) return;
    setProductAdminError("");
    await withAdminPendingAction("move-product", async () => {
      await updateProductApi(product.id, { category });
      await refreshCatalogFromApi({ showRefreshing: true });
    }).catch((err) => {
      setProductAdminError(err?.message || "No se pudo mover el producto.");
    });
  };

  // Gestión → Productos: "Por encargo" y "Solo retiro"
  const handleToggleProductFlag = async (product, patch) => {
    if (!ensureCatalogApiWritable()) return;
    setProductAdminError("");
    await withAdminPendingAction("product-flag", async () => {
      await updateProductApi(product.id, patch);
      await refreshCatalogFromApi({ showRefreshing: true });
    }).catch((err) => {
      setProductAdminError(err?.message || "No se pudo guardar el cambio.");
    });
  };

  const handleSelectPromoProduct = (product) => {
    const nextState = getPromoStateForProduct(product, "");
    setPromoProductId(product.id);
    setPromoPresentationLabel(nextState.presentationLabel);
    setPromoDiscountValue(nextState.discountValue);
    setPromoSearchValue(product.name);
    setPromoSearchOpen(false);
    setPromoAdminError("");
    setPromoSuccessMessage("");
  };

  const handlePromoPresentationLabelChange = (presentationLabel) => {
    if (!promoProduct) {
      setPromoPresentationLabel(presentationLabel);
      return;
    }

    const presentation =
      promoProduct.presentations.find((entry) => entry.label === presentationLabel) ??
      promoProduct.presentations[0];
    setPromoPresentationLabel(presentation?.label ?? presentationLabel);
    setPromoDiscountValue(getPromoStateForProduct(promoProduct, presentationLabel).discountValue);
    setPromoAdminError("");
    setPromoSuccessMessage("");
  };

  const handleApplyPromo = async () => {
    if (!ensureCatalogApiWritable()) return;
    if (!promoProduct) {
      setPromoAdminError("Elegí un producto.");
      setPromoSuccessMessage("");
      return;
    }
    if (syncLinks.some((l) => l?.productId === promoProduct.id)) {
      setPromoAdminError(
        "Este producto se maneja desde el sistema del local: cargá la oferta en Ventas → Oferta de productos y se actualiza sola en la web."
      );
      setPromoSuccessMessage("");
      return;
    }

    const validation = validatePromoDiscountInput(promoDiscountValue);
    if (!validation.ok) {
      setPromoAdminError(validation.message);
      setPromoSuccessMessage("");
      return;
    }

    const presentationLabel = resolvePromoPresentationLabel(
      promoProduct.presentations,
      promoPresentationLabel
    );
    const presentations = buildPromoPresentationUpdates(
      promoProduct,
      presentationLabel,
      validation.value
    );

    await withAdminPendingAction("apply-promo", async () => {
      await updateProductApi(promoProduct.id, { presentations });
      bumpAlerts();
      await refreshCatalogFromApi({ showRefreshing: true });
      setPromoAdminError("");
      setPromoSuccessMessage("Promo aplicada");
      setPromoDiscountValue(String(validation.value));
    }).catch((err) => {
      setPromoAdminError(err?.message || "No se pudo aplicar la promo.");
      setPromoSuccessMessage("");
    });
  };

  const handleRemovePromo = async () => {
    if (!ensureCatalogApiWritable()) return;
    if (!promoProduct) {
      setPromoAdminError("Elegí un producto.");
      setPromoSuccessMessage("");
      return;
    }

    const presentationLabel = resolvePromoPresentationLabel(
      promoProduct.presentations,
      promoPresentationLabel
    );
    const presentations = buildPromoPresentationUpdates(
      promoProduct,
      presentationLabel,
      null
    );

    await withAdminPendingAction("remove-promo", async () => {
      await updateProductApi(promoProduct.id, { presentations });
      bumpAlerts();
      await refreshCatalogFromApi({ showRefreshing: true });
      setPromoAdminError("");
      setPromoSuccessMessage("Promo quitada");
      setPromoDiscountValue("");
    }).catch((err) => {
      setPromoAdminError(err?.message || "No se pudo quitar la promo.");
      setPromoSuccessMessage("");
    });
  };

  // Botones de las alertas
  const handleOpenProductFromAlert = (productId) => {
    const product = products.find((p) => p.id === productId);
    if (!product) {
      setProductAdminError("Ese producto ya no existe en la web.");
      return;
    }
    handleStartEditProduct(product);
  };

  const handleOpenOrdersFromAlert = () => {
    setGestionTab("pedidos");
    setTimeout(() => {
      const section = document.querySelector(".orders-section");
      if (!section) return;
      const trigger = section.querySelector(".collapsible-trigger");
      if (trigger?.getAttribute("aria-expanded") === "false") trigger.click();
      section.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 150);
  };

  const handleStartEditProduct = (product) => {
    expandAdminCategory(product.category);
    setEditingProductId(product.id);
    setEditingProductDraft({
      id: product.id,
      name: product.name,
      category: product.category,
      image: product.image,
      productType: product.productType ?? "simple",
      isVegan: Boolean(product.isVegan),
      isKeto: Boolean(product.isKeto),
      isGlutenFree: Boolean(product.isGlutenFree),
      byOrder: Boolean(product.byOrder),
      pickupOnly: Boolean(product.pickupOnly),
      outOfStock: Boolean(product.outOfStock),
      shelfNote: product.shelfNote ?? "",
      presentations: product.presentations.map((presentation) => ({
        label: presentation.label,
        price: String(presentation.price),
      })),
      variants: (product.variants ?? []).map((variant) => ({
        id: variant.id,
        label: variant.label,
        image: variant.image,
        description: variant.description ?? "",
        contentsText: (variant.contents ?? []).join("\n"),
        isVegan: Boolean(variant.isVegan),
        outOfStock: Boolean(variant.outOfStock),
        prices: variant.prices ? { ...variant.prices } : {},
      })),
    });
    setProductAdminError("");
  };

  const handleEditProductField = (field, value) => {
    setEditingProductDraft((currentDraft) =>
      currentDraft
        ? {
            ...currentDraft,
            [field]: value,
          }
        : currentDraft
    );
  };

  const handleEditProductPresentationField = (index, field, value) => {
    setEditingProductDraft((currentDraft) => {
      if (!currentDraft) return currentDraft;
      return {
        ...currentDraft,
        presentations: currentDraft.presentations.map((presentation, presentationIndex) =>
          presentationIndex === index
            ? {
                ...presentation,
                [field]: value,
              }
            : presentation
        ),
      };
    });
  };

  const handleAddPresentationToDraft = () => {
    setEditingProductDraft((currentDraft) => {
      if (!currentDraft) return currentDraft;
      return {
        ...currentDraft,
        presentations: [...currentDraft.presentations, { label: "", price: "" }],
      };
    });
  };

  const handleRemovePresentationFromDraft = (index) => {
    setEditingProductDraft((currentDraft) => {
      if (!currentDraft || currentDraft.presentations.length === 1) return currentDraft;
      return {
        ...currentDraft,
        presentations: currentDraft.presentations.filter(
          (_, presentationIndex) => presentationIndex !== index
        ),
      };
    });
  };

  const handleEditVariantField = (index, field, value) => {
    setEditingProductDraft((currentDraft) => {
      if (!currentDraft) return currentDraft;
      return {
        ...currentDraft,
        variants: (currentDraft.variants ?? []).map((variant, variantIndex) =>
          variantIndex === index ? { ...variant, [field]: value } : variant
        ),
      };
    });
  };

  const handleAddVariantToDraft = () => {
    setEditingProductDraft((currentDraft) => {
      if (!currentDraft) return currentDraft;
      const nextIndex = (currentDraft.variants?.length ?? 0) + 1;
      return {
        ...currentDraft,
        variants: [
          ...(currentDraft.variants ?? []),
          {
            id: `${currentDraft.id}-sabor-${nextIndex}`,
            label: "",
            image: "",
            description: "",
            contentsText: "",
            isVegan: false,
            outOfStock: false,
          },
        ],
      };
    });
  };

  const handleRemoveVariantFromDraft = (index) => {
    setEditingProductDraft((currentDraft) => {
      if (!currentDraft || (currentDraft.variants?.length ?? 0) <= 1) return currentDraft;
      return {
        ...currentDraft,
        variants: currentDraft.variants.filter((_, variantIndex) => variantIndex !== index),
      };
    });
  };

  const handleClearVariantImage = (index) => {
    handleEditVariantField(index, "image", "");
  };

  const handleEditVariantImageFile = (index, event) => {
    const selectedFile = event.target.files?.[0];
    if (!selectedFile) return;

    loadOptimizedImage(selectedFile, (dataUrl) => handleEditVariantField(index, "image", dataUrl));
    event.target.value = "";
  };

  const handleEditProductImageFile = (event) => {
    const selectedFile = event.target.files?.[0];
    if (!selectedFile) return;

    loadOptimizedImage(selectedFile, (dataUrl) =>
      setEditingProductDraft((currentDraft) => (currentDraft ? { ...currentDraft, image: dataUrl } : currentDraft))
    );
    event.target.value = "";
  };

  const handleSaveEditedProduct = async (productId) => {
    if (!ensureCatalogApiWritable()) return;
    if (!editingProductDraft || editingProductDraft.id !== productId) return;

    const normalizedName = editingProductDraft.name.trim();
    const normalizedCategory = normalizeCategoryName(editingProductDraft.category || "");
    const sanitizedPresentations = editingProductDraft.presentations
      .map((presentation) => ({
        label: presentation.label.trim(),
        price: normalizePriceValue(presentation.price),
      }))
      .filter((presentation) => presentation.label && presentation.price > 0);

    if (!normalizedName) {
      setProductAdminError("El producto debe tener nombre.");
      return;
    }

    if (!normalizedCategory) {
      setProductAdminError("Seleccioná una categoría válida para el producto.");
      return;
    }

    if (isVeganFilterCategory(normalizedCategory) || isKetoFilterCategory(normalizedCategory)) {
      setProductAdminError(
        'Elegí el tipo de producto, no "Veganos/Keto". Marcá los checks de producto si corresponde.'
      );
      return;
    }

    const categoryExists = allCategories.some(
      (category) => category.toLowerCase() === normalizedCategory.toLowerCase()
    );
    if (!categoryExists) {
      setProductAdminError("La categoría no existe. Creala primero en el bloque de Categorías.");
      return;
    }

    if (!sanitizedPresentations.length) {
      setProductAdminError("Cargá al menos una presentación con precio válido.");
      return;
    }

    const hasFlavorVariants = productHasFlavorVariants(editingProductDraft.productType);
    const lineImage = editingProductDraft.image.trim() || DEFAULT_PRODUCT_IMAGE;
    const sanitizedVariants = hasFlavorVariants
      ? sanitizeVariants(
          (editingProductDraft.variants ?? []).map((variant) => ({
            id: variant.id,
            label: variant.label,
            image: variant.image,
            description: variant.description,
            contents: String(variant.contentsText ?? "")
              .split("\n")
              .map((entry) => entry.trim())
              .filter(Boolean),
            isVegan: variant.isVegan,
            outOfStock: variant.outOfStock,
            prices: variant.prices,
          })),
          {
            defaultImage: lineImage,
            lineImage,
            productType: editingProductDraft.productType,
          }
        )
      : [];

    if (hasFlavorVariants && !sanitizedVariants.length) {
      setProductAdminError("Cargá al menos un sabor con nombre.");
      return;
    }

    const normalizedShelfNote = hasFlavorVariants
      ? ""
      : sanitizeShelfNote(editingProductDraft.shelfNote);

    const updatedProduct = {
      id: editingProductDraft.id,
      name: normalizedName,
      category: normalizedCategory,
      image: editingProductDraft.image.trim() || DEFAULT_PRODUCT_IMAGE,
      productType: hasFlavorVariants ? editingProductDraft.productType : "simple",
      ...(hasFlavorVariants ? {} : { shelfNote: normalizedShelfNote }),
      isVegan: Boolean(editingProductDraft.isVegan),
      isKeto: Boolean(editingProductDraft.isKeto),
      isGlutenFree:
        Boolean(editingProductDraft.isGlutenFree) ||
        isGlutenFreeFilterCategory(normalizedCategory),
      byOrder: Boolean(editingProductDraft.byOrder),
      pickupOnly: Boolean(editingProductDraft.pickupOnly),
      outOfStock: Boolean(editingProductDraft.outOfStock),
      presentations: sanitizedPresentations.map((presentation) => ({
        label: presentation.label,
        price: Math.round(presentation.price),
      })),
      variants: sanitizedVariants,
    };

    await withAdminPendingAction("update-product", async () => {
      await updateProductApi(productId, updatedProduct);
      bumpAlerts();
      await refreshCatalogFromApi({ showRefreshing: true });
      expandAdminCategory(normalizedCategory);
      setEditingProductId(null);
      setEditingProductDraft(null);
      setProductAdminError("");
    }).catch((err) => {
      setProductAdminError(err?.message || "No se pudo actualizar el producto.");
    });
  };

  const handleCancelEditProduct = () => {
    setEditingProductId(null);
    setEditingProductDraft(null);
    setProductAdminError("");
  };

  const handleAdminLogin = async (event) => {
    event.preventDefault();
    setAdminError("");
    setIsAdminLoginPending(true);

    try {
      const { token } = await loginAdmin(adminUserInput, adminPasswordInput);
      setAdminToken(token);
      setIsAdmin(true);
      setActiveView("gestion");
      setExpandedAdminCategories(new Set());
      setIsCategoryToolsOpen(false);
      setIsAddProductOpen(false);
      setIsAdminModalOpen(false);
      setAdminUserInput("");
      setAdminPasswordInput("");
    } catch (err) {
      setAdminError(err?.message || "Usuario o clave incorrecta.");
    } finally {
      setIsAdminLoginPending(false);
    }
  };

  const handleAdminLogout = () => {
    clearAdminToken();
    setIsAdmin(false);
    setActiveView("catalogo");
    setExpandedAdminCategories(new Set());
    setIsCategoryToolsOpen(false);
    setIsAddProductOpen(false);
    setIsAdminModalOpen(false);
    setAdminUserInput("");
    setAdminPasswordInput("");
    setAdminError("");
    setEditingCategory(null);
    setEditingCategoryValue("");
    setNewCategory("");
    setCategoryAdminError("");
    setEditingProductId(null);
    setEditingProductDraft(null);
    setNewProductName("");
    setNewProductCategory("Sin tacc");
    setNewProductIsVegan(false);
    setNewProductIsKeto(false);
    setNewProductIsGlutenFree(false);
    setNewProductPresentation("1kg");
    setNewProductPrice("");
    setNewProductImage("");
    setProductAdminError("");
    setAdminPendingAction("");
  };

  const handleAdminAccessClick = () => {
    if (isAdmin) {
      setActiveView("gestion");
      return;
    }

    setAdminError("");
    setIsAdminModalOpen(true);
  };

  // Link directo: /#/admin abre el ingreso y, al entrar, lleva a Gestión
  const [wantsGestion, setWantsGestion] = useState(false);
  const [alertCount, setAlertCount] = useState(0);

  // número rojo en "Gestión" con las alertas activas
  useEffect(() => {
    if (!isAdmin || !getAdminToken()) return;
    fetch("/api/admin/alerts", { headers: { Authorization: `Bearer ${getAdminToken()}` } })
      .then((r) => (r.ok ? r.json() : null))
      .then((p) => p && setAlertCount((p.alerts ?? []).filter((a) => !a.resolvedAt && !a.mutedAt).length))
      .catch(() => {});
  }, [isAdmin]);
  useEffect(() => {
    if (route.kind !== "page" || route.slug !== "admin") return;
    window.history.replaceState(null, "", `${window.location.pathname}#/`);
    window.dispatchEvent(new HashChangeEvent("hashchange"));
    setWantsGestion(true);
    // la sesión de admin dura por pestaña: si esta pestaña no tiene sesión, pedimos ingresar
    if (!isAdmin || !getAdminToken()) {
      setAdminError("");
      setIsAdminModalOpen(true);
    }
  }, [route, isAdmin]);

  useEffect(() => {
    if (wantsGestion && isAdmin) {
      setActiveView("gestion");
      setWantsGestion(false);
    }
  }, [wantsGestion, isAdmin]);

  const handleCancelEditCategory = () => {
    setEditingCategory(null);
    setEditingCategoryValue("");
    setCategoryAdminError("");
  };

  const handleCategorySelect = (category) => {
    setSelectedProductId(null);

    if (category === "Todas") {
      setSelectedCategory("Todas");
      setCategorySearch("");
      return;
    }

    if (selectedCategory === category) {
      setSelectedCategory("Todas");
      setCategorySearch("");
      return;
    }

    setSelectedCategory(category);
    setCategorySearch("");
    requestAnimationFrame(() =>
      document.querySelector(".category-section")?.scrollIntoView({ behavior: "smooth", block: "start" })
    );
  };

  const handleResetCatalogView = useCallback(() => {
    setSelectedCategory("Todas");
    setCategorySearch("");
    setSelectedProductId(null);
  }, []);

  useEffect(() => {
    if (!selectedProductId) return;
    const product = products.find((item) => item.id === selectedProductId);
    if (!product) {
      setSelectedProductId(null);
    }
  }, [products, selectedProductId]);

  const catalogEmptyState = useMemo(() => {
    if (catalogLoadStatus === "loading" || visibleProducts.length > 0) {
      return null;
    }

    const searchText = categorySearch.trim();

    if (catalogLoadStatus === "offline" && products.length === 0) {
      return {
        message: "No pudimos cargar el catálogo. Revisá tu conexión e intentá de nuevo.",
        actionLabel: "Reintentar",
        onAction: () => refreshCatalogFromApi(),
      };
    }

    if (selectedProductId && searchText) {
      return {
        message: "El producto que buscabas ya no está en el catálogo.",
        actionLabel: "Ver todo el catálogo",
        onAction: handleResetCatalogView,
      };
    }

    if (searchText) {
      return {
        message: `No encontramos productos para «${searchText}».`,
        actionLabel: "Limpiar búsqueda",
        onAction: handleResetCatalogView,
      };
    }

    if (selectedCategory !== "Todas") {
      if (isVeganFilterCategory(selectedCategory)) {
        return {
          message: "No hay productos veganos marcados por ahora.",
          actionLabel: "Ver todas las categorías",
          onAction: handleResetCatalogView,
        };
      }
      if (isKetoFilterCategory(selectedCategory)) {
        return {
          message: "No hay productos aptos keto marcados por ahora.",
          actionLabel: "Ver todas las categorías",
          onAction: handleResetCatalogView,
        };
      }
      if (isGlutenFreeFilterCategory(selectedCategory)) {
        return {
          message: "No hay productos sin TACC marcados por ahora.",
          actionLabel: "Ver todas las categorías",
          onAction: handleResetCatalogView,
        };
      }
      return {
        message: `No hay productos en «${selectedCategory}» por ahora.`,
        actionLabel: "Ver todas las categorías",
        onAction: handleResetCatalogView,
      };
    }

    if (products.length === 0) {
      return {
        message: "El catálogo está vacío.",
        actionLabel: null,
        onAction: null,
      };
    }

    return null;
  }, [
    catalogLoadStatus,
    categorySearch,
    handleResetCatalogView,
    products.length,
    refreshCatalogFromApi,
    selectedCategory,
    selectedProductId,
    visibleProducts.length,
  ]);

  // Mapa y pie de página (catálogo y ficha de producto)
  const renderSiteBottom = () => (
    <>
      <GoogleReviews />
      <StoreMap address={site.legal?.domicilio} />
      <SiteFooter
        whatsappPhone={whatsappPhone}
        seller={site.legal}
        pages={site.pages}
        categories={allCategories}
        showAdminLink={!isAdmin}
        onAdminAccessClick={handleAdminAccessClick}
      />
    </>
  );

  // Modo emergencia: los clientes ven solo el cartel de cerrado (el dueño puede entrar igual a Gestión)
  if (storeClosed && !isAdmin && !isAdminModalOpen) {
    return (
      <div className="store-closed">
        <img src="/images/logo-canelo-2026.png" alt="Canelo Tienda Saludable" />
        <h1>Volvemos enseguida</h1>
        <p>{storeClosed.message || "Estamos haciendo unos ajustes en la tienda online. Mientras tanto, escribinos por WhatsApp y te atendemos."}</p>
        {whatsappPhone && (
          <a className="button primary" href={`https://wa.me/${whatsappPhone}`} target="_blank" rel="noopener noreferrer">
            Escribinos por WhatsApp
          </a>
        )}
        <p className="store-closed-addr">España 353, Alta Gracia</p>
        <button type="button" className="store-closed-admin" onClick={handleAdminAccessClick}>Ingreso administrador</button>
      </div>
    );
  }

  return (
    <div className={`app-container${site.decor?.navidad ? " decor-navidad" : ""}${route.kind === "product" ? " is-product-page" : ""}`}>
      <AnnouncementBar announcements={announcements} />
      <div className="site-top">
      <header className="site-header">
        <div className="site-header-row">
          {activeView === "catalogo" && (
            <button
              type="button"
              className="site-header-icon site-header-menu"
              aria-label={isNavOpen ? "Cerrar menú" : "Abrir menú"}
              aria-expanded={isNavOpen}
              onClick={() => setIsNavOpen((v) => !v)}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                {isNavOpen ? (
                  <path d="M6 6l12 12M18 6 6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                ) : (
                  <path d="M4 7h16M4 12h16M4 17h16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                )}
              </svg>
            </button>
          )}
          {activeView === "catalogo" && (
            <form
              className="site-header-search"
              role="search"
              onSubmit={(e) => {
                e.preventDefault();
                document.querySelector(".category-section, .catalog-empty-panel")?.scrollIntoView({ behavior: "smooth", block: "start" });
              }}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" strokeWidth="2" />
                <path d="m20 20-4-4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </svg>
              <input
                type="search"
                value={categorySearch}
                placeholder="Buscá productos o marcas…"
                aria-label="Buscar productos, marcas o categorías"
                onChange={(e) => {
                  setCategorySearch(e.target.value);
                  setSelectedProductId(null);
                  if (e.target.value.trim()) setSelectedCategory("Todas");
                  if (route.kind !== "home" && route.kind !== "category") window.location.hash = "#/";
                }}
              />
              <button type="submit" className="site-header-search-button">
                Buscar
              </button>
            </form>
          )}
          <h1 className="site-brand">
            <a href="#/" aria-label="Canelo Tienda Saludable, inicio">
              <picture>
                <source srcSet="/images/logo-canelo-2026.webp" type="image/webp" />
                <img
                  className="site-brand-logo"
                  src="/images/logo-canelo-2026.png"
                  alt="Canelo Tienda Saludable"
                  width={268}
                  height={80}
                />
              </picture>
            </a>
          </h1>
          {activeView === "catalogo" && (
            <div className="site-header-right">
              <span className="site-header-address">España 353, Alta Gracia</span>
              <a
                className="site-header-icon site-header-social"
                href="https://www.instagram.com/canelo.tiendasaludable/"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Instagram de Canelo"
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <rect x="3" y="3" width="18" height="18" rx="5" fill="none" stroke="currentColor" strokeWidth="2" />
                  <circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" strokeWidth="2" />
                  <circle cx="17.5" cy="6.5" r="1.2" fill="currentColor" />
                </svg>
              </a>
              {whatsappPhone && (
                <a
                  className="site-header-icon site-header-social"
                  href={`https://wa.me/${whatsappPhone}?text=${encodeURIComponent("Hola, tengo una consulta sobre la tienda Canelo.")}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="WhatsApp de Canelo"
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.3-.4.8-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6a2.7 2.7 0 0 0 1.8-1.2 2.2 2.2 0 0 0 .1-1.2c0-.1-.2-.2-.4-.3Z" />
                  </svg>
                </a>
              )}
              <button
                type="button"
                className="site-header-icon site-header-cart"
                onClick={() => setCartOpen(true)}
                aria-label={`Abrir carrito, ${totals.totalItems} productos`}
              >
                <ShoppingCart aria-hidden="true" />
                {totals.totalItems > 0 && <span className="site-header-cart-badge">{totals.totalItems}</span>}
              </button>
            </div>
          )}
        </div>

        {isAdmin && (
          <nav className="header-tabs" role="tablist" aria-label="Vistas de la tienda">
            <button
              type="button"
              role="tab"
              className={`header-tab ${activeView === "catalogo" ? "active" : ""}`}
              aria-selected={activeView === "catalogo"}
              onClick={() => setActiveView("catalogo")}
            >
              Catálogo
            </button>
            <button
              type="button"
              role="tab"
              className={`header-tab ${activeView === "gestion" ? "active" : ""}`}
              aria-selected={activeView === "gestion"}
              onClick={() => setActiveView("gestion")}
            >
              Gestión
              {alertCount > 0 && <span className="header-tab-badge">{alertCount}</span>}
            </button>
          </nav>
        )}

      </header>

      {activeView === "catalogo" && (
        <SiteNav menu={site.menu} categories={allCategories} route={route} mobileOpen={isNavOpen} onMobileOpenChange={setIsNavOpen} />
      )}
      </div>

      <main>
        {activeView === "catalogo" && route.kind === "arrepentimiento" && <ArrepentimientoPage whatsappPhone={whatsappPhone} />}
        {activeView === "catalogo" && route.kind === "page" && (
          <ContentPage page={site.pages[route.slug]} storePhone={whatsappPhone} />
        )}

        {activeView === "catalogo" && route.kind === "preview" && (() => {
          // Vista previa del producto que se está cargando en el sistema (ventana "Agregar producto")
          let data = null;
          try {
            data = JSON.parse(window.localStorage.getItem("canelo_vista_previa") || "null");
          } catch {
            data = null;
          }
          const p = data?.product;
          if (!p || !Array.isArray(p.presentations) || !p.presentations.length) {
            return (
              <section className="product-page-missing">
                <p>No hay ninguna vista previa para mostrar. Abrila desde el sistema (Agregar producto → Vista previa).</p>
              </section>
            );
          }
          const preview = { ...p, id: "vista-previa", brand: data.brand ?? "", previewDescription: data.description ?? "" };
          const noop = () => {};
          return (
            <section className="vista-previa">
              <p className="vista-previa-aviso">👀 Vista previa: así se va a ver en la página. Todavía no está guardado.</p>
              <h3 className="vista-previa-titulo">En el catálogo</h3>
              <div className="product-grid vista-previa-grid">
                <ProductTile product={preview} onAddToCart={noop} onOpen={noop} />
              </div>
              <h3 className="vista-previa-titulo">Página del producto</h3>
              <ProductPage product={preview} products={[preview]} items={[]} onAddToCart={noop} onAddFlavor={noop} onOpenProduct={noop} onBrandClick={noop} />
            </section>
          );
        })()}

        {activeView === "catalogo" && route.kind === "order" && (
          <OrderStatusPage orderId={route.orderId} onPaid={clearCart} />
        )}

        {activeView === "catalogo" && route.kind === "product" && (() => {
          const current = catalogProducts.find((p) => p.id === route.productId);
          if (!current) {
            return (
              <section className="product-page-missing">
                {catalogLoadStatus === "loading" ? (
                  <p>Cargando producto…</p>
                ) : (
                  <p>
                    Este producto ya no está disponible. <a href="#/">Ver toda la tienda</a>
                  </p>
                )}
              </section>
            );
          }
          return (
            <ProductPage
              product={giftTags.has(current.id) ? { ...current, giftTag: giftTags.get(current.id) } : current}
              products={catalogProducts}
              items={items}
              onAddToCart={handleAddToCart}
              onAddFlavor={handleAddFlavorLineToCart}
              onOpenProduct={openProduct}
              onBrandClick={searchBrand}
            />
          );
        })()}
        {activeView === "catalogo" && route.kind === "product" && renderSiteBottom()}

        {activeView === "catalogo" && route.kind === "offers" && (
          <section className="offers-heading">
            <h2>Ofertas</h2>
            {catalogLoadStatus !== "loading" && visibleProducts.length === 0 && (
              <p>Por ahora no hay productos en oferta. <a href="#/">Ver toda la tienda</a></p>
            )}
          </section>
        )}

        {activeView === "catalogo" && route.kind !== "page" && route.kind !== "order" && route.kind !== "arrepentimiento" && route.kind !== "product" && route.kind !== "preview" && (
          <>
            {catalogLoadStatus === "offline" && products.length > 0 && (
              <div className="catalog-offline-banner" role="status">
                No pudimos conectar con el servidor. Mostrando catálogo local.
              </div>
            )}

            {isCatalogRefreshing && (
              <p className="catalog-refreshing-banner" role="status" aria-live="polite">
                Actualizando catálogo…
              </p>
            )}

            {cartReconcileNotice && (
              <div className="cart-reconcile-banner" role="status" aria-live="polite">
                {cartReconcileNotice}
              </div>
            )}

            {route.kind === "home" && <BannerCarousel banners={site.banners} products={catalogProducts} whatsappPhone={whatsappPhone} />}

            {route.kind !== "offers" && (
              <CategoryCards
                categories={visibleCategoryChips}
                filters={storeFilters}
                products={catalogProducts}
                selected={selectedCategory}
                search={categorySearch}
                onSelect={handleCategorySelect}
                onClearSearch={() => setCategorySearch("")}
              />
            )}
            {route.kind !== "offers" && (
              <BrandFilter brands={categoryBrands} selected={selectedBrand} onSelect={setSelectedBrand} />
            )}


        <div aria-live="polite" aria-atomic="true" className="catalog-status-region">
          {catalogLoadStatus === "loading" && (
            <div className="catalog-loading" role="status">
              <span className="catalog-loading-spinner" aria-hidden="true" />
              <p>Cargando catálogo…</p>
            </div>
          )}

          {catalogEmptyState && (
            <div className="catalog-empty-panel empty-state">
              <p>{catalogEmptyState.message}</p>
              {catalogEmptyState.actionLabel && (
                <button type="button" className="button" onClick={catalogEmptyState.onAction}>
                  {catalogEmptyState.actionLabel}
                </button>
              )}
            </div>
          )}

          {catalogLoadStatus !== "loading" &&
            !catalogEmptyState &&
            listedGroups.map(([category, categoryProducts]) => (
              <section key={category} className="category-section">
                <div className="category-section-head">
                  <h2>{category}</h2>
                  {isHomeOverview && (
                    <button type="button" className="category-section-more" onClick={() => handleCategorySelect(category)}>
                      Ver {categoryProducts.length === 1 ? "el producto" : `los ${categoryProducts.length}`} →
                    </button>
                  )}
                </div>
                <div className="product-grid">
                  {categoryProducts.map((rawProduct) => giftTags.has(rawProduct.id) ? { ...rawProduct, giftTag: giftTags.get(rawProduct.id) } : rawProduct).map((product) => (
                    <ProductTile key={product.id} product={product} onAddToCart={handleAddToCart} onOpen={openProduct} />
                  ))}
                </div>
              </section>
            ))}
        </div>

            {renderSiteBottom()}
          </>
        )}

        {isAdmin && activeView === "gestion" && (
          <div className="gestion-tabs-bar">
            <div className="gestion-tabs" role="tablist" aria-label="Secciones de Gestión">
              {GESTION_TABS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={gestionTab === t.id}
                  className={`gestion-tab ${gestionTab === t.id ? "active" : ""}`}
                  onClick={() => setGestionTab(t.id)}
                >
                  <span aria-hidden="true">{t.icon}</span> {t.label}
                  {t.id === "hoy" && alertCount > 0 && <span className="header-tab-badge">{alertCount}</span>}
                  {t.id === "tienda" && announcementIssueCount > 0 && (
                    <span className="gestion-tab-bang" title="La barra de novedades no coincide con la tienda">!</span>
                  )}
                </button>
              ))}
            </div>
            <button className="button" type="button" onClick={handleAdminLogout}>
              Cerrar sesión
            </button>
          </div>
        )}

        {isAdmin && activeView === "gestion" && (
          <div hidden={gestionTab !== "hoy"}>
            <AlertsPanel
              onCountChange={setAlertCount}
              refreshKey={alertsRefreshKey}
              onOpenSystemItems={(request) => {
                setSyncFocus({ ...request, nonce: Date.now() });
                setGestionTab("sistema");
              }}
              onOpenOrders={handleOpenOrdersFromAlert}
              onCatalogChanged={() => refreshCatalogFromApi()}
            />
          </div>
        )}

        {isAdmin && activeView === "gestion" && gestionTab === "tienda" && (
          <>
            <SecurityPanel onLoggedOut={handleAdminLogout} />
            <AnnouncementIssues
              results={announcementChecks}
              announcements={announcements}
              onSaved={setAnnouncements}
              onDismiss={dismissAnnouncementCheck}
              onEdit={() => {
                setAnnouncementsEditorSignal((n) => n + 1);
                requestAnimationFrame(() =>
                  document.querySelector(".announcements-editor-section")?.scrollIntoView({ behavior: "smooth", block: "start" })
                );
              }}
            />
            <ShippingEditor onSaved={() => fetchCheckoutConfig().then((cfg) => cfg && setStoreCheckConfig(cfg))} />
            <AnnouncementsEditor announcements={announcements} onSaved={setAnnouncements} openSignal={announcementsEditorSignal} />
            <OrderMessageEditor site={site} onSaved={setSite} />
            <SiteContentEditor site={site} onSaved={setSite} />
          </>
        )}

        {isAdmin && activeView === "gestion" && gestionTab === "fiestas" && (
          <BannersEditor site={site} onSaved={setSite} products={products} categories={allCategories} whatsappPhone={whatsappPhone} />
        )}
        {isAdmin && activeView === "gestion" && gestionTab === "fiestas" && (
          <HolidayEditor
            site={site}
            onSaved={setSite}
            products={products}
            categories={allCategories}
            onGoToAnnouncements={() => setGestionTab("tienda")}
          />
        )}

        {isAdmin && activeView === "gestion" && gestionTab === "sistema" && (
          <SystemSyncPanel
            focus={syncFocus}
            products={products}
            onLinksSaved={() => {
              refreshCatalogFromApi();
              bumpAlerts();
            }}
          />
        )}

        {isAdmin && activeView === "gestion" && (gestionTab === "pedidos" || gestionTab === "productos") && (
          <AdminPanel
            part={gestionTab}
            products={products}
            onOpenSystemItems={(request) => {
              setSyncFocus({ ...request, nonce: Date.now() });
              setGestionTab("sistema");
            }}
            allCategories={allCategories}
            storeFilterCategories={storeFilterCategories}
            storeFiltersEditor={
              <StoreFiltersEditor
                site={site}
                onSiteSaved={setSite}
                products={products}
                shelfCategories={shelfCategories}
                onProductsChanged={() => refreshCatalogFromApi()}
              />
            }
            shelfCategories={shelfCategories}
            onMoveShelfCategory={handleMoveShelfCategory}
            productCategoryOptions={productCategoryOptions}
            categoryProductCount={categoryProductCount}
            adminGroupedProducts={adminGroupedProducts}
            expandedAdminCategories={expandedAdminCategories}
            onToggleAdminCategory={toggleAdminCategory}
            onExpandAllCategories={expandAllAdminCategories}
            onCollapseAllCategories={collapseAllAdminCategories}
            isCategoryToolsOpen={isCategoryToolsOpen}
            onToggleCategoryTools={() => setIsCategoryToolsOpen((value) => !value)}
            isAddProductOpen={isAddProductOpen}
            onToggleAddProduct={() => setIsAddProductOpen((value) => !value)}
            isPromoToolsOpen={isPromoToolsOpen}
            onTogglePromoTools={() => setIsPromoToolsOpen((value) => !value)}
            promoProduct={promoProduct}
            promoSearchValue={promoSearchValue}
            onPromoSearchChange={setPromoSearchValue}
            promoSearchOpen={promoSearchOpen}
            onPromoSearchOpenChange={setPromoSearchOpen}
            promoSearchProducts={promoSearchProducts}
            promoSearchShowNoMatches={promoSearchShowNoMatches}
            onSelectPromoProduct={handleSelectPromoProduct}
            promoPresentationLabel={promoPresentationLabel}
            onPromoPresentationLabelChange={handlePromoPresentationLabelChange}
            promoDiscountValue={promoDiscountValue}
            onPromoDiscountChange={setPromoDiscountValue}
            promoAdminError={promoAdminError}
            promoSuccessMessage={promoSuccessMessage}
            onApplyPromo={handleApplyPromo}
            onRemovePromo={handleRemovePromo}
            newCategory={newCategory}
            onNewCategoryChange={setNewCategory}
            editingCategory={editingCategory}
            editingCategoryValue={editingCategoryValue}
            onEditingCategoryValueChange={setEditingCategoryValue}
            onAddCategory={handleAddCategory}
            categoryAdminError={categoryAdminError}
            onStartEditCategory={handleStartEditCategory}
            onSaveCategory={handleSaveCategory}
            onCancelEditCategory={handleCancelEditCategory}
            onDeleteCategory={handleDeleteCategory}
            newProductName={newProductName}
            onNewProductNameChange={setNewProductName}
            newProductShelfNote={newProductShelfNote}
            onNewProductShelfNoteChange={setNewProductShelfNote}
            newProductType={newProductType}
            onNewProductTypeChange={setNewProductType}
            newProductCategory={newProductCategory}
            onNewProductCategoryChange={setNewProductCategory}
            newProductPresentations={newProductPresentations}
            onNewProductPresentationChange={handleNewProductPresentationChange}
            onAddNewProductPresentation={handleAddNewProductPresentation}
            onRemoveNewProductPresentation={handleRemoveNewProductPresentation}
            newProductVariants={newProductVariants}
            onNewProductVariantChange={handleNewProductVariantChange}
            onAddNewProductVariant={handleAddNewProductVariant}
            onRemoveNewProductVariant={handleRemoveNewProductVariant}
            onNewProductVariantImageFile={handleNewProductVariantImageFile}
            onClearNewProductVariantImage={handleClearNewProductVariantImage}
            newProductImage={newProductImage}
            onNewProductImageChange={setNewProductImage}
            newProductIsVegan={newProductIsVegan}
            onNewProductIsVeganChange={setNewProductIsVegan}
            newProductIsKeto={newProductIsKeto}
            onNewProductIsKetoChange={setNewProductIsKeto}
            newProductIsGlutenFree={newProductIsGlutenFree}
            onNewProductIsGlutenFreeChange={setNewProductIsGlutenFree}
            onNewProductImageFile={handleNewProductImageFile}
            onAddProduct={handleAddProduct}
            productAdminError={productAdminError}
            adminPendingAction={adminPendingAction}
            isCatalogApiAvailable={isCatalogApiAvailable}
            editingProductId={editingProductId}
            editingProductDraft={editingProductDraft}
            onStartEditProduct={handleStartEditProduct}
            onMoveProduct={handleMoveProductCategory}
            onToggleProductFlag={handleToggleProductFlag}
            onSetExtraCategories={(product, extraCategories) => handleToggleProductFlag(product, { extraCategories })}
            onEditProductField={handleEditProductField}
            onEditProductPresentationField={handleEditProductPresentationField}
            onAddPresentationToDraft={handleAddPresentationToDraft}
            onRemovePresentationFromDraft={handleRemovePresentationFromDraft}
            onEditProductImageFile={handleEditProductImageFile}
            onEditVariantField={handleEditVariantField}
            onAddVariantToDraft={handleAddVariantToDraft}
            onRemoveVariantFromDraft={handleRemoveVariantFromDraft}
            onEditVariantImageFile={handleEditVariantImageFile}
            onClearVariantImage={handleClearVariantImage}
            onSaveEditedProduct={handleSaveEditedProduct}
            onCancelEditProduct={handleCancelEditProduct}
            onDeleteProduct={handleDeleteProduct}
            onLogout={handleAdminLogout}
            normalizeCategoryName={normalizeCategoryName}
            onCatalogRefresh={refreshCatalogFromApi}
            onPendingChange={setAdminPendingAction}
          />
        )}
      </main>

      <button
        className="header-icon-button cart-icon-button floating-cart-button"
        type="button"
        onClick={() => setCartOpen(true)}
        aria-label={`Abrir carrito, ${totals.totalItems} productos`}
      >
        <ShoppingCart aria-hidden="true" />
        {totals.totalItems > 0 && (
          <span
            className={`cart-badge${isCartBadgeBumping ? " cart-badge--bump" : ""}`}
            aria-hidden="true"
            onAnimationEnd={() => setIsCartBadgeBumping(false)}
          >
            {totals.totalItems}
          </span>
        )}
      </button>

      {activeView === "catalogo" && !isCartOpen && <WhatsAppFloat phone={whatsappPhone} />}

      <CartDrawer
        whatsappPhone={whatsappPhone}
        orderMessage={site?.orderMessage}
        storeAddress={site?.legal?.domicilio}
        isOpen={isCartOpen}
        onClose={() => setCartOpen(false)}
        items={items}
        pickupOnlyNames={[...new Set(items.map((i) => products.find((p) => p.id === i.productId)).filter((p) => p?.pickupOnly).map((p) => p.name))]}
        totals={totals}
        setQuantity={setQuantity}
        removeItem={removeItem}
        clearCart={clearCart}
        onSavePreviousCart={handleSavePreviousCart}
        previousCartOffer={previousCartOffer}
        onRestorePreviousCart={handleRestorePreviousCart}
        onDismissPreviousCart={handleDismissPreviousCart}
      />

      <FlavorPickerPanel
        isOpen={isFlavorPickerOpen}
        line={activeFlavorLine}
        onClose={handleCloseFlavorPicker}
        onAddToCart={handleAddFlavorLineToCart}
        selectedPresentation={
          activeFlavorLine ? getLinePresentationLabel(activeFlavorLine) : ""
        }
        onPresentationChange={
          activeFlavorLine && flavorLineShowsPresentationsOnCard(activeFlavorLine)
            ? (label) => setLinePresentationLabel(activeFlavorLine.id, label)
            : undefined
        }
      />

      {isAdminModalOpen && (
        <>
          <button
            className="overlay"
            onClick={() => setIsAdminModalOpen(false)}
            aria-label="Cerrar modal de administrador"
          />
          <div className="modal-card admin-modal">
            {adminRecovering ? (
              <AdminRecovery
                initialUser={adminUserInput}
                onBack={() => setAdminRecovering(false)}
                onDone={(m) => {
                  setAdminRecovering(false);
                  setAdminPasswordInput("");
                  setAdminError("");
                  setAdminInfo(m);
                }}
              />
            ) : (
            <>
            <h2>Ingreso administrador</h2>
            {adminInfo && <p className="system-sync-notice">{adminInfo}</p>}
            <form className="admin-login-form" onSubmit={handleAdminLogin}>
              <label className="field-label" htmlFor="admin-user">
                Usuario
              </label>
              <input
                id="admin-user"
                type="text"
                value={adminUserInput}
                onChange={(event) => setAdminUserInput(event.target.value)}
                placeholder="Ingresar usuario"
                autoComplete="username"
              />

              <label className="field-label" htmlFor="admin-password">
                Clave
              </label>
              <input
                id="admin-password"
                type="password"
                value={adminPasswordInput}
                onChange={(event) => setAdminPasswordInput(event.target.value)}
                placeholder="Ingresar clave"
                autoComplete="current-password"
              />

              {adminError && <p className="admin-error">{adminError}</p>}

              <div className="modal-actions">
                <button
                  className="button"
                  type="button"
                  onClick={() => setIsAdminModalOpen(false)}
                >
                  Cancelar
                </button>
                <button className="button primary" type="submit" disabled={isAdminLoginPending}>
                  {isAdminLoginPending ? "Ingresando…" : "Ingresar"}
                </button>
              </div>
              <button type="button" className="admin-forgot" onClick={() => { setAdminError(""); setAdminInfo(""); setAdminRecovering(true); }}>
                ¿Olvidaste la clave?
              </button>
            </form>
            </>
            )}
          </div>
        </>
      )}

      <CartAddToast message={cartAddToastMessage} />

      <ExitConfirmDialog
        isOpen={isExitConfirmOpen}
        onStay={handleStayOnSite}
        onLeave={handleLeaveSite}
      />
      {imageNotice && (
        <div className="image-notice" role="status" aria-live="polite">
          {imageNotice}
        </div>
      )}
    </div>
  );
}
