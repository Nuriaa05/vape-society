import { formatDateInputAR } from "@/lib/formatters";
import type { StockAdjustmentInput } from "@/lib/repositories/stock-repository";
import type {
  StockClassification,
  StockSummary,
  SupplierPayable,
} from "@/lib/supplier-credit";
import { productView } from "./catalog";
import type {
  DemoData,
  DemoMovement,
  DemoProduct,
  DemoPurchase,
  DemoRequest,
} from "./model";
import { payableSummary, payableView } from "./payables";
import {
  addEvent,
  demoDate,
  DemoError,
  findById,
  includesText,
  reservedQuantity,
  sum,
} from "./shared";

type MovementInput = Pick<DemoMovement, "type" | "sourceType" | "sourceId"> &
  Partial<Pick<DemoMovement, "note" | "reversalOf">>;

export function movement(
  data: DemoData,
  product: DemoProduct,
  qty: number,
  input: MovementInput,
) {
  const entry: DemoMovement = {
    id: crypto.randomUUID(),
    date: new Date().toISOString(),
    productId: product.id,
    productName: product.name,
    qty,
    note: null,
    reversalOf: null,
    canReverse: input.sourceType === "ManualAdjustment",
    ...input,
  };
  data.movements.unshift(entry);
  return entry;
}

export function changeStock(
  product: DemoProduct,
  qty: number,
  classification?: "Pagada" | "Credito" | "SinSeguimiento",
) {
  product.physicalStock += qty;
  if (classification === "Pagada")
    product.paidQty = Math.max(0, product.paidQty + qty);
  if (classification === "Credito")
    product.creditQty = Math.max(0, product.creditQty + qty);
  const positiveStock = Math.max(0, product.physicalStock);
  product.paidQty = Math.min(product.paidQty, positiveStock);
  product.creditQty = Math.min(
    product.creditQty,
    positiveStock - product.paidQty,
  );
}

export function stockRows(data: DemoData) {
  return data.products
    .filter((product) => !product.archived)
    .map((product) => {
      const reservedStock = reservedQuantity(data, product.id);
      const unclassifiedQty = Math.max(
        0,
        product.physicalStock - product.paidQty - product.creditQty,
      );
      return {
        ...productView(data, product),
        productId: product.id,
        productName: product.name,
        reservedStock,
        availableStock: Math.max(0, product.physicalStock - reservedStock),
        paidQty: product.paidQty,
        creditQty: product.creditQty,
        unclassifiedQty,
        paidValueCents: product.paidQty * product.costAmountCents,
        creditValueCents: product.creditQty * product.costAmountCents,
        unclassifiedValueCents: unclassifiedQty * product.costAmountCents,
        totalValueCents:
          Math.max(0, product.physicalStock) * product.costAmountCents,
      };
    });
}

export function stockSummary(
  data: DemoData,
  query: string | null = null,
): StockSummary {
  const rows = stockRows(data).filter((row) =>
    includesText(query, row.productName, row.barcode),
  );
  const retailValueCents = sum(
    rows,
    (row) => Math.max(0, row.physicalStock) * row.priceAmountCents,
  );
  const supplierDebtCents = payableSummary(
    data.payables.map(payableView),
  ).balanceCents;
  const general = data.priceLists.find((item) => item.isGeneral && item.active);
  const quantity = 3;
  const wholesalePrices = new Map(
    (general?.tiers ?? [])
      .filter((tier) => tier.minimumQty <= quantity)
      .sort((a, b) => a.minimumQty - b.minimumQty)
      .flatMap((tier) =>
        tier.prices
          .filter((price) => price.itemType === "Product")
          .map((price) => [price.itemId, price.priceAmountCents] as const),
      ),
  );
  return {
    physicalStock: sum(rows, (row) => row.physicalStock),
    reservedStock: sum(rows, (row) => row.reservedStock),
    availableStock: sum(rows, (row) => row.availableStock),
    paidQty: sum(rows, (row) => row.paidQty),
    creditQty: sum(rows, (row) => row.creditQty),
    unclassifiedQty: sum(rows, (row) => row.unclassifiedQty),
    paidValueCents: sum(rows, (row) => row.paidValueCents),
    creditValueCents: sum(rows, (row) => row.creditValueCents),
    unclassifiedValueCents: sum(rows, (row) => row.unclassifiedValueCents),
    totalValueCents: sum(rows, (row) => row.totalValueCents),
    retailValueCents,
    supplierDebtCents,
    netRetailValueCents: retailValueCents - supplierDebtCents,
    wholesaleValueCents: general
      ? sum(
          rows,
          (row) =>
            Math.max(0, row.physicalStock) *
            (wholesalePrices.get(row.id) ?? row.priceAmountCents),
        )
      : null,
    wholesaleReference: general
      ? {
          listName: general.name,
          quantity,
          fallbackProductCount: rows.filter(
            (row) => row.physicalStock > 0 && !wholesalePrices.has(row.id),
          ).length,
        }
      : null,
  };
}

function checkStock(data: DemoData, product: DemoProduct, qty: number) {
  if (product.physicalStock + qty < reservedQuantity(data, product.id)) {
    throw new DemoError(`No hay stock disponible para ${product.name}.`);
  }
}

export function stockRequest(data: DemoData, request: DemoRequest) {
  const {
    method,
    path: [, section, id, action],
    query,
  } = request;
  if (method === "GET") {
    if (section === "summary") return stockSummary(data, query.get("q"));
    if (section === "movements") return data.movements;
    return stockRows(data);
  }
  if (section === "adjustments") {
    const input = request.input as StockAdjustmentInput;
    const product = findById(data.products, input.productId, "Producto");
    const qty =
      input.type === "ConteoFisico"
        ? input.physicalStock - product.physicalStock
        : input.type === "Ingreso"
          ? input.qty
          : -input.qty;
    checkStock(data, product, qty);
    changeStock(product, qty);
    const entry = movement(data, product, qty, {
      type: "Ajuste",
      sourceType: "ManualAdjustment",
      sourceId: product.id,
      note: input.reason ?? null,
    });
    addEvent(data, {
      type: "stock",
      title: "Ajuste de stock registrado",
      description: product.name,
      entityId: product.id,
      quantity: qty,
    });
    return entry;
  }
  if (section === "classifications") {
    const input = request.input as StockClassification & {
      operationId: string;
    };
    const existing = data.movements.find(
      (entry) => entry.sourceId === input.operationId,
    );
    if (existing) return existing;
    const product = findById(data.products, input.productId, "Producto");
    if (
      input.qty >
      product.physicalStock - product.paidQty - product.creditQty
    ) {
      throw new DemoError("No hay suficientes unidades sin clasificar.");
    }
    if (input.classification === "Pagada") product.paidQty += input.qty;
    else product.creditQty += input.qty;
    const entry = movement(data, product, 0, {
      type: "Clasificacion",
      sourceType: "StockClassification",
      sourceId: input.operationId,
      note: input.reason,
    });
    addEvent(data, {
      type: "stock",
      title: "Mercadería clasificada",
      description: product.name,
      entityId: product.id,
      quantity: input.qty,
    });
    return entry;
  }
  if (section === "movements" && action === "reverse") {
    const original = findById(data.movements, id, "Movimiento");
    if (
      !original.canReverse ||
      data.movements.some((entry) => entry.reversalOf === original.id)
    ) {
      throw new DemoError("El movimiento no se puede revertir.");
    }
    const product = findById(data.products, original.productId, "Producto");
    checkStock(data, product, -original.qty);
    changeStock(product, -original.qty);
    const { reason } = request.input as { reason: string | null };
    const entry = movement(data, product, -original.qty, {
      type: "Reverso",
      sourceType: "ManualReversal",
      sourceId: product.id,
      note: reason,
      reversalOf: original.id,
    });
    addEvent(data, {
      type: "stock",
      title: "Ajuste revertido",
      description: product.name,
      entityId: product.id,
      quantity: -original.qty,
    });
    return entry;
  }
  throw new DemoError("Operación de stock no disponible.", 404);
}

type PurchaseInput = Pick<
  DemoPurchase,
  "supplierId" | "date" | "status" | "operationId"
> &
  Pick<
    DemoPurchase,
    | "paymentCondition"
    | "dueDate"
    | "paymentDate"
    | "paymentMethod"
    | "paymentReference"
  > & {
    items: Array<
      Pick<
        DemoPurchase["items"][number],
        "productId" | "qty" | "unitCostAmountCents"
      >
    >;
  };

function purchaseView(data: DemoData, purchase: DemoPurchase) {
  const payable = data.payables.find((item) => item.purchaseId === purchase.id);
  return { ...purchase, payable: payable ? payableView(payable) : null };
}

function registerPurchase(data: DemoData, purchase: DemoPurchase) {
  purchase.status = "Registrada";
  const supplier = findById(data.suppliers, purchase.supplierId, "Proveedor");
  supplier.lastPurchase = formatDateInputAR(purchase.date);
  for (const item of purchase.items) {
    const product = findById(data.products, item.productId, "Producto");
    changeStock(product, item.qty, purchase.paymentCondition);
    movement(data, product, item.qty, {
      type: "Compra",
      sourceType: "Purchase",
      sourceId: purchase.id,
    });
  }
  if (purchase.paymentCondition === "Credito") {
    const payable: SupplierPayable = {
      id: crypto.randomUUID(),
      supplierId: supplier.id,
      supplierName: supplier.name,
      purchaseId: purchase.id,
      title: `Compra de ${supplier.name}`,
      amountCents: purchase.totalAmountCents,
      dueDate: purchase.dueDate ?? formatDateInputAR(),
      status: "Pendiente",
      balanceCents: purchase.totalAmountCents,
      refundPendingCents: 0,
      payments: [],
      refunds: [],
    };
    data.payables.unshift(payable);
  }
  addEvent(data, {
    type: "purchases",
    title: "Compra registrada",
    description: supplier.name,
    entityId: purchase.id,
    amountCents: purchase.totalAmountCents,
    status: purchase.status,
  });
}

export function purchasesRequest(data: DemoData, request: DemoRequest) {
  const {
    method,
    path: [, id, action],
  } = request;
  if (method === "GET") {
    return id
      ? purchaseView(data, findById(data.purchases, id, "Compra"))
      : data.purchases.map((purchase) => purchaseView(data, purchase));
  }
  if (id && (action || method === "DELETE")) {
    const purchase = findById(data.purchases, id, "Compra");
    if (method === "DELETE" && purchase.status === "Pendiente") {
      data.purchases = data.purchases.filter((item) => item.id !== id);
      return;
    }
    if (action === "register" && purchase.status === "Pendiente") {
      registerPurchase(data, purchase);
      return purchaseView(data, purchase);
    }
    if (action === "cancel" && purchase.status !== "Anulada") {
      if (purchase.status === "Registrada") {
        for (const item of purchase.items) {
          const product = findById(data.products, item.productId, "Producto");
          checkStock(data, product, -item.qty);
          changeStock(product, -item.qty, purchase.paymentCondition);
          movement(data, product, -item.qty, {
            type: "Reverso",
            sourceType: "Purchase",
            sourceId: purchase.id,
          });
        }
      }
      purchase.status = "Anulada";
      purchase.cancelReason = (
        request.input as { reason: string | null }
      ).reason;
      purchase.cancelledAt = new Date().toISOString();
      const payable = data.payables.find(
        (item) => item.purchaseId === purchase.id,
      );
      if (payable) {
        payable.cancelledAt = purchase.cancelledAt;
        payable.cancelReason = purchase.cancelReason;
      }
      addEvent(data, {
        type: "purchases",
        title: "Compra anulada",
        description: purchase.supplier.name,
        entityId: purchase.id,
        status: purchase.status,
      });
      return purchaseView(data, purchase);
    }
    throw new DemoError("La compra ya cambió de estado.", 409);
  }

  const input = request.input as PurchaseInput;
  const existing = id
    ? findById(data.purchases, id, "Compra")
    : data.purchases.find(
        (purchase) =>
          input.operationId && purchase.operationId === input.operationId,
      );
  if (method === "POST" && existing) return purchaseView(data, existing);
  if (existing && existing.status !== "Pendiente")
    throw new DemoError("Solo se editan compras pendientes.", 409);
  const supplier = findById(data.suppliers, input.supplierId, "Proveedor");
  const items = input.items.map((item) => {
    const product = findById(data.products, item.productId, "Producto");
    return {
      ...item,
      id: crypto.randomUUID(),
      productName: product.name,
      name: product.name,
      lineTotalAmountCents: item.unitCostAmountCents * item.qty,
    };
  });
  const purchase: DemoPurchase = {
    ...existing,
    ...input,
    id: existing?.id ?? crypto.randomUUID(),
    date: input.date.length === 10 ? demoDate(input.date) : input.date,
    supplier: { id: supplier.id, name: supplier.name },
    items,
    status: "Pendiente",
    totalAmountCents: sum(items, (item) => item.lineTotalAmountCents),
    cancelReason: null,
    cancelledAt: null,
  };
  if (existing) Object.assign(existing, purchase);
  else data.purchases.unshift(purchase);
  if (input.status === "Registrada") registerPurchase(data, purchase);
  else
    addEvent(data, {
      type: "purchases",
      title: "Compra pendiente guardada",
      description: supplier.name,
      entityId: purchase.id,
      amountCents: purchase.totalAmountCents,
    });
  return purchaseView(data, purchase);
}
