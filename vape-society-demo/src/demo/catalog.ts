import type {
  CategorySetting,
  LocalSettings,
  PaymentMethodSetting,
} from "@/lib/contracts";
import type { PriceList, PricingLine, PricingPreview } from "@/lib/price-lists";
import type { ApiProduct } from "@/lib/repositories/products-repository";
import type {
  DemoCombo,
  DemoCoupon,
  DemoData,
  DemoProduct,
  DemoRequest,
  DemoSupplier,
} from "./model";
import {
  addEvent,
  DemoError,
  findById,
  includesText,
  reservedQuantity,
  sum,
} from "./shared";

export function productView(data: DemoData, product: DemoProduct): ApiProduct {
  const supplier = data.suppliers.find(
    (item) => item.id === product.supplierId,
  );
  return {
    ...product,
    category: findById(
      data.settings.categories,
      product.categoryId,
      "Categoría",
    ),
    supplier: supplier ? { id: supplier.id, name: supplier.name } : null,
  };
}

export function comboView(data: DemoData, combo: DemoCombo): DemoCombo {
  const items = combo.items.map((item) => {
    const product = findById(data.products, item.productId, "Producto");
    return { ...item, productName: product.name, barcode: product.barcode };
  });
  const productsTotalAmountCents = sum(
    items,
    (item) =>
      findById(data.products, item.productId, "Producto").priceAmountCents *
      item.qty,
  );
  return {
    ...combo,
    items,
    productsTotalAmountCents,
    discountAmountCents: productsTotalAmountCents - combo.priceAmountCents,
  };
}

function verifyBarcode(
  data: DemoData,
  barcode: string | null | undefined,
  id: string,
) {
  if (
    barcode &&
    [...data.products, ...data.combos].some(
      (item) => item.barcode === barcode && item.id !== id,
    )
  ) {
    throw new DemoError("El código de barras ya está en uso.", 409);
  }
}

export function productsRequest(data: DemoData, request: DemoRequest) {
  const {
    method,
    path: [, id, code],
    query,
  } = request;
  if (method === "GET") {
    if (id === "barcode") {
      const item = data.products.find(
        (product) => !product.archived && product.barcode === code,
      );
      if (!item) throw new DemoError("Producto no encontrado.", 404);
      return productView(data, item);
    }
    if (id && id !== "alerts")
      return productView(data, findById(data.products, id, "Producto"));
    return data.products
      .filter(
        (item) => query.get("includeArchived") === "true" || !item.archived,
      )
      .filter(
        (item) =>
          id !== "alerts" ||
          item.physicalStock - reservedQuantity(data, item.id) <= item.minStock,
      )
      .filter((item) => includesText(query.get("q"), item.name, item.barcode))
      .slice(0, Number(query.get("limit") ?? data.products.length))
      .map((item) => productView(data, item));
  }
  const input = request.input as Partial<DemoProduct>;
  const item =
    method === "POST"
      ? ({
          barcode: null,
          supplierId: null,
          physicalStock: 0,
          paidQty: 0,
          creditQty: 0,
          archived: false,
          ...input,
          id: crypto.randomUUID(),
        } as DemoProduct)
      : findById(data.products, id, "Producto");
  verifyBarcode(data, input.barcode, item.id);
  Object.assign(item, input);
  if (method === "POST") data.products.push(item);
  addEvent(data, {
    type: "products",
    title: method === "POST" ? "Producto creado" : "Producto actualizado",
    description: item.name,
    entityId: item.id,
  });
  return productView(data, item);
}

export function combosRequest(data: DemoData, request: DemoRequest) {
  const {
    method,
    path: [, id],
    query,
  } = request;
  if (method === "GET") {
    return data.combos
      .filter(
        (item) =>
          query.get("includeArchived") === "true" ||
          (!item.archived &&
            item.items.every(
              (part) =>
                !findById(data.products, part.productId, "Producto").archived,
            )),
      )
      .map((item) => comboView(data, item));
  }
  const input = request.input as Pick<
    DemoCombo,
    "name" | "barcode" | "priceAmountCents" | "items"
  > & { archived?: boolean };
  const combo =
    method === "POST"
      ? {
          ...input,
          id: crypto.randomUUID(),
          productsTotalAmountCents: 0,
          discountAmountCents: 0,
          archived: false,
        }
      : findById(data.combos, id, "Combo");
  verifyBarcode(data, input.barcode, combo.id);
  Object.assign(combo, input);
  if (method === "POST") data.combos.push(combo);
  addEvent(data, {
    type: "combos",
    title: method === "POST" ? "Combo creado" : "Combo actualizado",
    description: combo.name,
    entityId: combo.id,
  });
  return comboView(data, combo);
}

export function catalogRequest(data: DemoData, request: DemoRequest) {
  const code = request.path[2];
  const product = data.products.find(
    (item) => !item.archived && item.barcode === code,
  );
  if (product) return { itemType: "Product", item: productView(data, product) };
  const combo = data.combos.find(
    (item) => !item.archived && item.barcode === code,
  );
  if (combo) return { itemType: "Combo", item: comboView(data, combo) };
  throw new DemoError("No se encontró el código.", 404);
}

export function suppliersRequest(data: DemoData, request: DemoRequest) {
  const {
    method,
    path: [, id],
    query,
  } = request;
  if (method === "GET") {
    return id
      ? findById(data.suppliers, id, "Proveedor")
      : data.suppliers.filter(
          (item) => query.get("activeOnly") !== "true" || item.active,
        );
  }
  const input = request.input as Partial<DemoSupplier>;
  const supplier =
    method === "POST"
      ? ({
          phone: "",
          email: null,
          lastPurchase: null,
          active: true,
          notes: null,
          ...input,
          id: crypto.randomUUID(),
        } as DemoSupplier)
      : findById(data.suppliers, id, "Proveedor");
  Object.assign(supplier, input);
  if (method === "POST") data.suppliers.push(supplier);
  addEvent(data, {
    type: "suppliers",
    title: method === "POST" ? "Proveedor creado" : "Proveedor actualizado",
    description: supplier.name,
    entityId: supplier.id,
  });
  return supplier;
}

export function couponsRequest(data: DemoData, request: DemoRequest) {
  const {
    method,
    path: [, id],
  } = request;
  if (method === "GET") return data.coupons;
  if (method === "DELETE") {
    data.coupons = data.coupons.filter((coupon) => coupon.id !== id);
    return;
  }
  const input = request.input as Partial<DemoCoupon>;
  const coupon =
    method === "POST"
      ? ({
          discountBasisPoints: null,
          discountAmountCents: null,
          enabled: true,
          ...input,
          id: crypto.randomUUID(),
        } as DemoCoupon)
      : findById(data.coupons, id, "Cupón");
  const code = (input.code ?? coupon.code).trim().toUpperCase();
  if (
    data.coupons.some((item) => item.id !== coupon.id && item.code === code)
  ) {
    throw new DemoError("Ya existe un cupón con ese código.", 409);
  }
  Object.assign(coupon, input, { code });
  if (method === "POST") data.coupons.push(coupon);
  return coupon;
}

export function settingsRequest(data: DemoData, request: DemoRequest) {
  const {
    method,
    path: [, section, id],
  } = request;
  const settings = data.settings;
  if (!section) return settings;
  if (section === "categories") {
    if (method === "GET") return settings.categories;
    if (method === "DELETE") {
      if (data.products.some((product) => product.categoryId === id)) {
        throw new DemoError("La categoría está asociada a productos.", 409);
      }
      settings.categories = settings.categories.filter(
        (item) => item.id !== id,
      );
      return;
    }
    const input = request.input as Pick<CategorySetting, "name">;
    if (method === "POST") {
      const category = { ...input, id: crypto.randomUUID() };
      settings.categories.push(category);
      return category;
    }
    return Object.assign(findById(settings.categories, id, "Categoría"), input);
  }
  if (section === "payment-methods") {
    if (method === "GET") return settings.paymentMethods;
    if (method === "DELETE") {
      if (data.sales.some((sale) => sale.paymentMethodId === id)) {
        throw new DemoError("El medio de pago está asociado a ventas.", 409);
      }
      settings.paymentMethods = settings.paymentMethods.filter(
        (item) => item.id !== id,
      );
      return;
    }
    const input = request.input as Partial<PaymentMethodSetting> & {
      name: string;
    };
    if (method === "POST") {
      const payment = {
        enabled: true,
        surchargeBasisPoints: 0,
        cashHandling: false,
        ...input,
        id: crypto.randomUUID(),
      };
      settings.paymentMethods.push(payment);
      return payment;
    }
    return Object.assign(
      findById(settings.paymentMethods, id, "Medio de pago"),
      input,
    );
  }
  switch (section) {
    case "business":
    case "receipt":
      Object.assign(settings[section], request.input);
      break;
    case "default-margin":
      settings.defaultMargin = (
        request.input as { defaultMarginPct: number }
      ).defaultMarginPct;
      break;
    case "combo-ticket-mode":
      settings.comboTicketMode = (
        request.input as Pick<LocalSettings, "comboTicketMode">
      ).comboTicketMode;
      break;
    default:
      throw new DemoError("Configuración no disponible.", 404);
  }
  addEvent(data, {
    type: "settings",
    title: "Configuración actualizada",
    description: settings.business.name,
    entityId: section,
  });
}

type PricingItem = Pick<PricingLine, "itemType" | "itemId">;
type PreviewInput = {
  customerId?: string;
  items: Array<PricingItem & { qty: number }>;
  catalogItems?: PricingItem[];
};

export function resolvePricePreview(
  data: DemoData,
  input: PreviewInput,
): PricingPreview {
  const customer = input.customerId
    ? findById(data.customers, input.customerId, "Cliente")
    : null;
  if (customer && !customer.active)
    throw new DemoError("El cliente está archivado.");
  const list = data.priceLists.find((item) =>
    customer?.priceListId ? item.id === customer.priceListId : item.isGeneral,
  );
  if (!list?.active) throw new DemoError("La lista de precios está archivada.");

  const cart = input.items.map((line) => ({
    ...line,
    components:
      line.itemType === "Combo"
        ? findById(data.combos, line.itemId, "Combo").items.map((item) => ({
            productId: item.productId,
            qtyPerCombo: item.qty,
          }))
        : [],
  }));
  const countedUnits = sum(
    cart,
    (item) =>
      item.qty *
      (item.itemType === "Product"
        ? 1
        : sum(item.components, (component) => component.qtyPerCombo)),
  );
  const tiers = list.tiers
    .filter((tier) => tier.minimumQty <= countedUnits)
    .sort((a, b) => a.minimumQty - b.minimumQty);

  function priceLine(
    item: PricingItem,
    qty: number,
    components: PricingLine["components"] = [],
  ): PricingLine {
    const record = findById<DemoCombo | DemoProduct>(
      item.itemType === "Combo" ? data.combos : data.products,
      item.itemId,
      "Artículo",
    );
    if (record.archived) throw new DemoError("El artículo está archivado.");
    const basePriceAmountCents = record.priceAmountCents;
    let appliedPriceAmountCents = basePriceAmountCents;
    let effectiveMinimumQty: number | null = null;
    for (const tier of tiers) {
      const price = tier.prices.find(
        (cell) =>
          cell.itemType === item.itemType && cell.itemId === item.itemId,
      );
      if (price) {
        effectiveMinimumQty = tier.minimumQty;
        appliedPriceAmountCents = price.priceAmountCents;
      }
    }
    return {
      itemType: item.itemType,
      itemId: item.itemId,
      qty,
      components,
      basePriceAmountCents,
      appliedPriceAmountCents,
      effectiveMinimumQty,
      origin: effectiveMinimumQty === null ? "Catalog" : "List",
    };
  }
  const lines = cart.map((item) => priceLine(item, item.qty, item.components));
  const catalogPrices = (input.catalogItems ?? []).map((item) =>
    priceLine(item, 0),
  );
  return {
    listId: list.id,
    listName: list.name,
    countedUnits,
    globalMinimumQty: tiers.at(-1)?.minimumQty ?? null,
    lines,
    catalogPrices,
    fingerprint: JSON.stringify([list.id, list.name, countedUnits, lines]),
  };
}

export function priceListsRequest(data: DemoData, request: DemoRequest) {
  const {
    method,
    path: [, id, action],
    query,
  } = request;
  if (id === "preview")
    return resolvePricePreview(data, request.input as PreviewInput);
  if (method === "GET") {
    return id
      ? findById(data.priceLists, id, "Lista")
      : data.priceLists.filter(
          (list) => list.active || query.get("includeInactive") === "true",
        );
  }
  const input = request.input as Pick<PriceList, "name" | "tiers"> & {
    active?: boolean;
  };
  if (method === "PATCH")
    return Object.assign(findById(data.priceLists, id, "Lista"), input);
  const tiers =
    action === "duplicate"
      ? findById(data.priceLists, id, "Lista").tiers
      : input.tiers;
  const list = {
    id: crypto.randomUUID(),
    isGeneral: false,
    name: input.name,
    active: true,
    tiers,
  };
  data.priceLists.push(list);
  return list;
}
