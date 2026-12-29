import { Check, ChevronDown, ChevronUp, Pencil, Trash2, Vegan, X } from "lucide-react";
import AdminOrderCard from "./AdminOrderCard";
import { useEffect, useState } from "react";
import { fetchOrders } from "../api/orders";

const ORDER_STATUS = {
  paid: ["Pagado con Mercado Pago", "paid"],
  pending_payment: ["Pago pendiente", "pending"],
  payment_rejected: ["Pago rechazado", "bad"],
  payment_review: ["Revisar pago", "bad"],
  cancelled: ["Cancelado", "bad"],
  refunded: ["Devuelto", "bad"],
  sent_whatsapp: ["WhatsApp (efectivo/transf.)", "wa"],
};

function OrderStatusBadge({ order }) {
  const [label, tone] = ORDER_STATUS[order.status] ?? [order.status, "wa"];
  return <span className={`order-status order-status-${tone}`}>{label}</span>;
}
import CollapsibleSection from "./CollapsibleSection";
import ProductEditModal from "./ProductEditModal";
import ProductSyncLinks from "./ProductSyncLinks";
import AdminPresentationsFields from "./AdminPresentationsFields";
import AdminVariantsFields from "./AdminVariantsFields";
import { productHasFlavorVariants } from "../utils/sanitizeCatalog";
import { formatAdminPresentationsSummary } from "../utils/adminPromo";
import { formatPrice } from "../utils/whatsapp";


function ProductListItem({ product, categoryOptions, onMoveProduct, onToggleProductFlag, onSetExtraCategories, isActionDisabled }) {
  const extras = Array.isArray(product.extraCategories) ? product.extraCategories : [];
  const extraOptions = (categoryOptions ?? []).filter((c) => c !== product.category && !extras.includes(c));
  return (
    <li className="admin-product-list-item">
      <div className="admin-product-list-row">
        <div className="admin-product-list-info">
          <span className="admin-product-list-name">{product.name}</span>
          <span className="admin-product-list-meta">
            {formatAdminPresentationsSummary(product.presentations)}
            {product.isVegan && (
              <>
                {" "}
                <span className="admin-product-list-badge" aria-label="Vegano">
                  <Vegan aria-hidden="true" />
                </span>
              </>
            )}
            {product.isKeto && (
              <>
                {" "}
                <span className="admin-product-list-badge" aria-label="Apto keto">
                  <img src="/images/keto-badge.svg" alt="" aria-hidden="true" />
                </span>
              </>
            )}
            {product.isGlutenFree && (
              <>
                {" "}
                <span className="admin-product-list-badge" aria-label="Sin TACC">
                  <img src="/images/gluten-free.svg" alt="" aria-hidden="true" />
                </span>
              </>
            )}
            {product.outOfStock && <span className="admin-product-list-stock">Sin stock</span>}
          </span>
        </div>
        <div className="admin-product-list-actions">
          <label className="admin-product-flag" title="La web muestra «Encargar» y deja pedirlo aunque en el sistema tenga stock 0">
            <input
              type="checkbox"
              checked={Boolean(product.byOrder)}
              disabled={isActionDisabled}
              onChange={(event) => onToggleProductFlag?.(product, { byOrder: event.target.checked })}
            />
            <span>Por encargo</span>
          </label>
          <label className="admin-product-flag" title="Si está en el carrito, el cliente no puede elegir envío a domicilio">
            <input
              type="checkbox"
              checked={Boolean(product.pickupOnly)}
              disabled={isActionDisabled}
              onChange={(event) => onToggleProductFlag?.(product, { pickupOnly: event.target.checked })}
            />
            <span>Solo retiro</span>
          </label>
          <label className="admin-product-move">
            <span>Mover a</span>
            <select
              className="select-field"
              value={product.category}
              disabled={isActionDisabled}
              onChange={(event) => {
                if (event.target.value && event.target.value !== product.category) onMoveProduct?.(product, event.target.value);
              }}
            >
              {(categoryOptions ?? []).map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>
      <div className="admin-product-extra">
        <span className="admin-product-extra-label">También en:</span>
        {extras.map((c) => (
          <span key={c} className="admin-product-extra-chip">
            {c}
            <button
              type="button"
              aria-label={`Sacar de ${c}`}
              disabled={isActionDisabled}
              onClick={() => onSetExtraCategories?.(product, extras.filter((x) => x !== c))}
            >
              ×
            </button>
          </span>
        ))}
        {extraOptions.length > 0 && (
          <select
            className="select-field admin-product-extra-add"
            value=""
            disabled={isActionDisabled}
            onChange={(event) => {
              if (event.target.value) onSetExtraCategories?.(product, [...extras, event.target.value]);
            }}
          >
            <option value="">+ Sumar a otra categoría</option>
            {extraOptions.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        )}
      </div>
    </li>
  );
}

function CategoryAdminRow({
  category,
  categoryProductCount,
  normalizeCategoryName,
  editingCategory,
  editingCategoryValue,
  onEditingCategoryValueChange,
  onSaveCategory,
  onCancelEditCategory,
  onStartEditCategory,
  onDeleteCategory,
  isActionDisabled,
  isMutating,
  canMoveUp,
  canMoveDown,
  onMoveUp,
  onMoveDown,
  showReorder,
  showEdit,
}) {
  if (editingCategory === category) {
    return (
      <li className="category-list-item">
        <div className="category-edit-grid">
          <input
            type="text"
            value={editingCategoryValue}
            onChange={(event) => onEditingCategoryValueChange(event.target.value)}
            disabled={isActionDisabled}
          />
          <div className="category-item-actions">
            <button
              className="admin-icon-button admin-icon-button-primary"
              type="button"
              onClick={() => onSaveCategory(category)}
              aria-label={`Guardar categoría ${category}`}
              disabled={isActionDisabled}
            >
              <Check aria-hidden="true" />
            </button>
            <button
              className="admin-icon-button"
              type="button"
              onClick={onCancelEditCategory}
              aria-label="Cancelar edición"
              disabled={isMutating}
            >
              <X aria-hidden="true" />
            </button>
          </div>
        </div>
      </li>
    );
  }

  return (
    <li className="category-list-item">
      <div className="category-item-content">
        <div className="category-item-main">
          <span>{category}</span>
          <small>
            {categoryProductCount[normalizeCategoryName(category)] ?? 0} productos
          </small>
        </div>
        <div className="category-item-actions">
          {showReorder && (
            <>
              <button
                className="admin-icon-button"
                type="button"
                onClick={onMoveUp}
                aria-label={`Subir categoría ${category}`}
                disabled={isActionDisabled || !canMoveUp}
              >
                <ChevronUp aria-hidden="true" />
              </button>
              <button
                className="admin-icon-button"
                type="button"
                onClick={onMoveDown}
                aria-label={`Bajar categoría ${category}`}
                disabled={isActionDisabled || !canMoveDown}
              >
                <ChevronDown aria-hidden="true" />
              </button>
            </>
          )}
          {showEdit && (
            <>
              <button
                className="admin-icon-button"
                type="button"
                onClick={() => onStartEditCategory(category)}
                aria-label={`Editar categoría ${category}`}
                disabled={isActionDisabled}
              >
                <Pencil aria-hidden="true" />
              </button>
              <button
                className="admin-icon-button admin-icon-button-danger"
                type="button"
                onClick={() => onDeleteCategory(category)}
                aria-label={`Eliminar categoría ${category}`}
                disabled={isActionDisabled}
              >
                <Trash2 aria-hidden="true" />
              </button>
            </>
          )}
        </div>
      </div>
    </li>
  );
}

export default function AdminPanel({
  part = "todo",
  onOpenSystemItems,
  products,
  allCategories,
  storeFilterCategories,
  storeFiltersEditor = null,
  shelfCategories,
  onMoveShelfCategory,
  productCategoryOptions,
  categoryProductCount,
  adminGroupedProducts,
  expandedAdminCategories,
  onToggleAdminCategory,
  onExpandAllCategories,
  onCollapseAllCategories,
  isCategoryToolsOpen,
  onToggleCategoryTools,
  isAddProductOpen,
  onToggleAddProduct,
  isPromoToolsOpen,
  onTogglePromoTools,
  promoProduct,
  promoSearchValue,
  onPromoSearchChange,
  promoSearchOpen,
  onPromoSearchOpenChange,
  promoSearchProducts,
  promoSearchShowNoMatches,
  onSelectPromoProduct,
  promoPresentationLabel,
  onPromoPresentationLabelChange,
  promoDiscountValue,
  onPromoDiscountChange,
  promoAdminError,
  promoSuccessMessage,
  onApplyPromo,
  onRemovePromo,
  newCategory,
  onNewCategoryChange,
  editingCategory,
  editingCategoryValue,
  onEditingCategoryValueChange,
  onAddCategory,
  categoryAdminError,
  onStartEditCategory,
  onSaveCategory,
  onCancelEditCategory,
  onDeleteCategory,
  newProductName,
  onNewProductNameChange,
  newProductShelfNote,
  onNewProductShelfNoteChange,
  newProductType,
  onNewProductTypeChange,
  newProductCategory,
  onNewProductCategoryChange,
  newProductPresentations,
  onNewProductPresentationChange,
  onAddNewProductPresentation,
  onRemoveNewProductPresentation,
  newProductVariants,
  onNewProductVariantChange,
  onAddNewProductVariant,
  onRemoveNewProductVariant,
  onNewProductVariantImageFile,
  onClearNewProductVariantImage,
  newProductImage,
  onNewProductImageChange,
  newProductIsVegan,
  onNewProductIsVeganChange,
  newProductIsKeto,
  onNewProductIsKetoChange,
  newProductIsGlutenFree,
  onNewProductIsGlutenFreeChange,
  onNewProductImageFile,
  onAddProduct,
  productAdminError,
  adminPendingAction,
  isCatalogApiAvailable,
  editingProductId,
  editingProductDraft,
  onStartEditProduct,
  onEditProductField,
  onEditProductPresentationField,
  onAddPresentationToDraft,
  onRemovePresentationFromDraft,
  onEditProductImageFile,
  onEditVariantField,
  onAddVariantToDraft,
  onRemoveVariantFromDraft,
  onEditVariantImageFile,
  onSaveEditedProduct,
  onCancelEditProduct,
  onDeleteProduct,
  onMoveProduct,
  onToggleProductFlag,
  onSetExtraCategories,
  onLogout,
  normalizeCategoryName,
  onCatalogRefresh,
  onPendingChange,
}) {
  const isMutating = Boolean(adminPendingAction);
  const isReadOnly = !isCatalogApiAvailable;
  const isActionDisabled = isMutating || isReadOnly;
  const [isOrdersOpen, setIsOrdersOpen] = useState(part === "pedidos");
  const [orders, setOrders] = useState([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [ordersError, setOrdersError] = useState("");

  useEffect(() => {
    if (!isOrdersOpen) return undefined;

    let cancelled = false;
    setOrdersLoading(true);
    setOrdersError("");

    fetchOrders()
      .then((data) => {
        if (!cancelled) setOrders(data);
      })
      .catch((err) => {
        if (!cancelled) {
          setOrdersError(err?.message || "No se pudieron cargar los pedidos.");
          setOrders([]);
        }
      })
      .finally(() => {
        if (!cancelled) setOrdersLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOrdersOpen]);

  return (
    <section className="admin-section">
      {isReadOnly && (
        <p className="admin-error">
          La API de catálogo no está disponible. La gestión está en modo solo lectura.
        </p>
      )}
      {isMutating && <p className="field-label">Guardando cambios...</p>}

      {(part === "pedidos" || part === "todo") && (
      <CollapsibleSection
        className="orders-section"
        title="Pedidos recientes"
        isOpen={isOrdersOpen}
        onToggle={() => setIsOrdersOpen((value) => !value)}
      >
        {ordersLoading && <p className="field-label">Cargando pedidos…</p>}
        {ordersError && <p className="admin-error">{ordersError}</p>}
        {!ordersLoading && !ordersError && orders.length === 0 && (
          <p className="field-label">Todavía no hay pedidos registrados.</p>
        )}
        {!ordersLoading && orders.length > 0 && (
          <ul className="admin-orders-list">
            {orders.map((order) => (
              <AdminOrderCard key={order.id} order={order} StatusBadge={OrderStatusBadge} onUpdated={(patch) => setOrders((list) => list.map((o) => (o.id === order.id ? { ...o, ...patch } : o)))} />
            ))}
          </ul>
        )}
      </CollapsibleSection>
      )}

      {part !== "hoy" && part !== "pedidos" && (
      <>

      <CollapsibleSection
        title="Categorías"
        isOpen={isCategoryToolsOpen}
        onToggle={onToggleCategoryTools}
      >
        <div className="category-admin-card">
          <form className="category-form" onSubmit={onAddCategory}>
            <input
              type="text"
              value={newCategory}
              onChange={(event) => onNewCategoryChange(event.target.value)}
              placeholder="Nueva categoría"
              disabled={isActionDisabled}
            />
            <button className="button primary" type="submit" disabled={isActionDisabled}>
              Agregar
            </button>
          </form>
          {categoryAdminError && <p className="admin-error">{categoryAdminError}</p>}

          {storeFiltersEditor}

          <div className="category-admin-block">
            <h3 className="category-admin-block-title">Categorías de estante</h3>
            <p className="category-admin-block-hint">
              Orden en el catálogo cuando el cliente ve «Todas».
            </p>
            <ul className="category-list">
              {shelfCategories.map((category, index) => (
                <CategoryAdminRow
                  key={category}
                  category={category}
                  categoryProductCount={categoryProductCount}
                  normalizeCategoryName={normalizeCategoryName}
                  editingCategory={editingCategory}
                  editingCategoryValue={editingCategoryValue}
                  onEditingCategoryValueChange={onEditingCategoryValueChange}
                  onSaveCategory={onSaveCategory}
                  onCancelEditCategory={onCancelEditCategory}
                  onStartEditCategory={onStartEditCategory}
                  onDeleteCategory={onDeleteCategory}
                  isActionDisabled={isActionDisabled}
                  isMutating={isMutating}
                  showReorder
                  showEdit
                  canMoveUp={index > 0}
                  canMoveDown={index < shelfCategories.length - 1}
                  onMoveUp={() => onMoveShelfCategory(category, -1)}
                  onMoveDown={() => onMoveShelfCategory(category, 1)}
                />
              ))}
            </ul>
          </div>
        </div>
      </CollapsibleSection>

      <p className="admin-products-note">
        Para agregar, editar o borrar productos usá el sistema del local: lista de precios → <b>+ Agregar producto</b> o{" "}
        <b>✏️ Editar todo</b>. Acá solo se ordenan por categoría.
      </p>
      {productAdminError && !editingProductDraft && <p className="admin-error">{productAdminError}</p>}

      <section className="admin-products-section">
        <div className="admin-products-header">
          <h3>Productos por categoría</h3>
          <div className="admin-products-header-actions">
            <button
              className="button button-sm"
              type="button"
              onClick={onExpandAllCategories}
              disabled={isMutating}
            >
              Expandir todo
            </button>
            <button
              className="button button-sm"
              type="button"
              onClick={onCollapseAllCategories}
              disabled={isMutating}
            >
              Colapsar todo
            </button>
          </div>
        </div>

        <div className="admin-category-groups">
          {adminGroupedProducts.map(([category, categoryProducts]) => {
            const isExpanded = expandedAdminCategories.has(category);
            const panelId = `admin-cat-${slugifyCategoryId(category)}`;

            return (
              <article key={category} className="admin-category-group">
                <button
                  type="button"
                  className="admin-category-group-trigger"
                  aria-expanded={isExpanded}
                  aria-controls={panelId}
                  onClick={() => onToggleAdminCategory(category)}
                >
                  <span className="admin-category-group-label">
                    <span className="admin-category-group-title">{category}</span>
                    <span className="admin-category-group-count">
                      {categoryProducts.length} producto{categoryProducts.length === 1 ? "" : "s"}
                    </span>
                  </span>
                  <ChevronDown
                    className={`collapsible-chevron admin-category-chevron ${isExpanded ? "is-open" : ""}`}
                    aria-hidden="true"
                  />
                </button>

                <div
                  id={panelId}
                  className={`admin-category-group-panel ${isExpanded ? "is-open" : ""}`}
                  hidden={!isExpanded}
                >
                  <ul className="admin-product-list">
                    {categoryProducts.map((product) => (
                      <ProductListItem
                        key={product.id}
                        product={product}
                        categoryOptions={productCategoryOptions}
                        onMoveProduct={onMoveProduct}
                        onToggleProductFlag={onToggleProductFlag}
                        onSetExtraCategories={onSetExtraCategories}
                        isActionDisabled={isActionDisabled}
                      />
                    ))}
                  </ul>
                </div>
              </article>
            );
          })}
        </div>
      </section>
      </>
      )}

      {editingProductDraft && editingProductId && (
        <ProductEditModal
          draft={editingProductDraft}
          productCategoryOptions={productCategoryOptions}
          productAdminError={productAdminError}
          onClose={onCancelEditProduct}
          onSave={() => onSaveEditedProduct(editingProductId)}
          onEditProductField={onEditProductField}
          onEditProductPresentationField={onEditProductPresentationField}
          onAddPresentationToDraft={onAddPresentationToDraft}
          onRemovePresentationFromDraft={onRemovePresentationFromDraft}
          onEditProductImageFile={onEditProductImageFile}
          onEditVariantField={onEditVariantField}
          onAddVariantToDraft={onAddVariantToDraft}
          onRemoveVariantFromDraft={onRemoveVariantFromDraft}
          onEditVariantImageFile={onEditVariantImageFile}
          isActionDisabled={isActionDisabled}
          isSaving={isMutating}
          syncSlot={
            <ProductSyncLinks
              product={products?.find((p) => p.id === editingProductId)}
              products={products}
              onOpenSystemItems={onOpenSystemItems}
              onClose={onCancelEditProduct}
            />
          }
        />
      )}
    </section>
  );
}

function slugifyCategoryId(category) {
  return category.replace(/\s+/g, "-").toLowerCase();
}
