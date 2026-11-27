import type { SaleFinance } from "@/lib/collections";
import type { SaleReceiptResponse } from "@/lib/desktop-printer";
import type { QuoteSaleInput } from "@/lib/repositories/sales-repository";
import { comboView, resolvePricePreview } from "./catalog";
import {
  addPlan,
  monthlyInstallments,
  saveSettlements,
  settlementSchedule,
} from "./finance";
import { changeStock, movement } from "./inventory";
import type { DemoData, DemoRequest, DemoSale } from "./model";
import {
  addEvent,
  DemoError,
  findById,
  page,
  reservedQuantity,
  saleQuantities,
  sum,
} from "./shared";

type SaleInput = Omit<QuoteSaleInput, "items"> & {
  items: Array<{ itemId: string; itemType: "Product" | "Combo"; qty: number }>;
};

function quoteFinance(
  input: SaleInput,
  total: number,
): SaleFinance | undefined {
  if (input.pricingOnly) return;
  if (input.paymentTerms === "DirectInstallments") {
    if (!input.directPlan || !input.customerId)
      throw new DemoError("Elegí un cliente y completá el plan de cuotas.");
    const upfrontAmountCents = input.directPlan.upfrontAmountCents ?? 0;
    const financedAmountCents = total - upfrontAmountCents;
    return {
      paymentTerms: input.paymentTerms,
      upfrontAmountCents,
      financedAmountCents,
      installments: monthlyInstallments(
        financedAmountCents,
        input.directPlan.installmentCount,
        input.directPlan.firstDueDate,
      ),
    };
  }
  if (input.paymentTerms === "CardInstallments") {
    if (!input.cardPlan) throw new DemoError("Completá el plan de tarjeta.");
    return {
      paymentTerms: input.paymentTerms,
      upfrontAmountCents: 0,
      financedAmountCents: total,
      installments: [],
      cardPlan: {
        ...input.cardPlan,
        settlements: settlementSchedule(input.cardPlan.settlements, total),
      },
    };
  }
}

function prepareSale(data: DemoData, input: SaleInput) {
  const { catalogPrices: _catalogPrices, ...pricing } = resolvePricePreview(
    data,
    input,
  );
  const terms = input.paymentTerms ?? "Immediate";
  const payment =
    terms === "DirectInstallments"
      ? null
      : findById(
          data.settings.paymentMethods,
          input.paymentMethodId ?? "",
          "Medio de pago",
        );
  if (payment && !payment.enabled)
    throw new DemoError("Elegí un medio de pago habilitado.");
  const couponCode = input.couponCode?.trim().toUpperCase();
  const coupon = couponCode
    ? data.coupons.find((item) => item.enabled && item.code === couponCode)
    : null;
  if (couponCode && !coupon)
    throw new DemoError("El cupón no está disponible.");

  const items = pricing.lines.map((line): DemoSale["items"][number] => {
    const product =
      line.itemType === "Product"
        ? findById(data.products, line.itemId, "Producto")
        : null;
    const combo =
      line.itemType === "Combo"
        ? comboView(data, findById(data.combos, line.itemId, "Combo"))
        : null;
    const record = product ?? combo!;
    return {
      id: crypto.randomUUID(),
      itemType: line.itemType,
      productId: product?.id ?? null,
      comboId: combo?.id ?? null,
      productName: record.name,
      name: record.name,
      barcode: record.barcode ?? "",
      qty: line.qty,
      unitPriceAmountCents: line.appliedPriceAmountCents,
      lineTotalAmountCents: line.qty * line.appliedPriceAmountCents,
      comboDiscountAmountCents: combo?.discountAmountCents,
      components: combo?.items.map((item) => ({
        ...item,
        barcode: item.barcode ?? "",
        qtyPerCombo: item.qty,
        qty: item.qty * line.qty,
      })),
    };
  });
  if (!items.length)
    throw new DemoError("Agregá al menos un producto o combo.");
  let costAmountCents = 0;
  for (const [id, qty] of saleQuantities(items)) {
    const product = findById(data.products, id, "Producto");
    if (product.archived)
      throw new DemoError("La venta contiene un producto archivado.");
    if (
      !input.allowNegativeStock &&
      qty > product.physicalStock - reservedQuantity(data, id)
    ) {
      throw new DemoError(`No hay stock disponible para ${product.name}.`, 409);
    }
    costAmountCents += qty * product.costAmountCents;
  }
  const subtotalAmountCents = sum(items, (item) => item.lineTotalAmountCents);
  const discountAmountCents =
    coupon?.discountType === "Percentage"
      ? Math.round(
          (subtotalAmountCents * (coupon.discountBasisPoints ?? 0)) / 10000,
        )
      : Math.min(subtotalAmountCents, coupon?.discountAmountCents ?? 0);
  const netAmountCents = subtotalAmountCents - discountAmountCents;
  const surchargeBasisPoints =
    payment?.surchargeBasisPoints ??
    input.directSurchargeBasisPoints ??
    input.directPlan?.surchargeBasisPoints ??
    0;
  const surchargeAmountCents = Math.round(
    (netAmountCents * surchargeBasisPoints) / 10000,
  );
  const totalAmountCents = netAmountCents + surchargeAmountCents;
  const cashReceivedAmountCents = payment?.cashHandling
    ? (input.cashReceivedAmountCents ?? null)
    : null;
  const changeAmountCents =
    cashReceivedAmountCents === null
      ? null
      : Math.max(0, cashReceivedAmountCents - totalAmountCents);
  const cashShortfallAmountCents =
    cashReceivedAmountCents === null
      ? 0
      : Math.max(0, totalAmountCents - cashReceivedAmountCents);
  const finance = quoteFinance(input, totalAmountCents);
  pricing.fingerprint = JSON.stringify([
    pricing.fingerprint,
    terms,
    payment?.id,
    coupon?.id,
    surchargeBasisPoints,
    discountAmountCents,
    totalAmountCents,
  ]);
  return {
    payment,
    items,
    costAmountCents,
    quote: {
      pricing,
      finance,
      subtotalAmountCents,
      discountAmountCents,
      netAmountCents,
      surchargeBasisPoints,
      surchargeAmountCents,
      totalAmountCents,
      cashReceivedAmountCents,
      changeAmountCents,
      cashShortfallAmountCents,
      couponId: coupon?.id ?? null,
      couponCode: coupon?.code ?? null,
      couponType: coupon?.discountType ?? null,
      couponBasisPoints: coupon?.discountBasisPoints ?? null,
      couponValueAmountCents: coupon?.discountAmountCents ?? null,
    },
  };
}

function saleReceipt(data: DemoData, sale: DemoSale) {
  return {
    business: data.settings.business,
    receipt: data.settings.receipt,
    sale: {
      ...sale,
      couponCode: sale.couponCode ?? null,
      surchargeBasisPoints: sale.surchargeBasisPoints ?? 0,
    },
    items: sale.items,
    totals: {
      subtotalAmountCents: sale.subtotalAmountCents ?? sale.totalAmountCents,
      discountAmountCents: sale.discountAmountCents ?? 0,
      netAmountCents: sale.netAmountCents ?? sale.totalAmountCents,
      surchargeAmountCents: sale.surchargeAmountCents ?? 0,
      totalAmountCents: sale.totalAmountCents,
      cashReceivedAmountCents: sale.cashReceivedAmountCents ?? null,
      changeAmountCents: sale.changeAmountCents ?? null,
    },
    legend: "Comprobante de demostración",
  } satisfies SaleReceiptResponse;
}

function moveSaleStock(data: DemoData, sale: DemoSale, direction: -1 | 1) {
  for (const [id, qty] of saleQuantities(sale.items)) {
    const product = findById(data.products, id, "Producto");
    if (
      direction < 0 &&
      !sale.allowNegativeStock &&
      qty > product.physicalStock - reservedQuantity(data, id)
    ) {
      throw new DemoError(`No hay stock disponible para ${product.name}.`, 409);
    }
    changeStock(product, direction * qty);
    movement(data, product, direction * qty, {
      type: direction < 0 ? "Venta" : "Reverso",
      sourceType: "Sale",
      sourceId: sale.id,
      note: sale.number,
    });
  }
}

function saleEvent(data: DemoData, sale: DemoSale, title: string) {
  addEvent(data, {
    type: "sales",
    title: `${title} ${sale.number}`,
    description: sale.items.map((item) => item.name).join(", "),
    entityId: sale.id,
    amountCents: sale.totalAmountCents,
    status: sale.status === "Anulada" ? sale.status : sale.deliveryStatus,
  });
}

export function salesRequest(data: DemoData, request: DemoRequest) {
  const {
    method,
    path: [, id, action],
    query,
  } = request;
  if (method === "GET") {
    if (action === "receipt")
      return saleReceipt(data, findById(data.sales, id, "Venta"));
    return page(data.sales, query, Math.max(data.sales.length, 1)).items;
  }
  if (id === "quote")
    return prepareSale(data, request.input as SaleInput).quote;
  if (id) {
    const sale = findById(data.sales, id, "Venta");
    if (sale.status !== "Confirmada")
      throw new DemoError("La venta está anulada.", 409);
    if (action === "deliver") {
      if (sale.deliveryStatus === "Entregado") return sale;
      sale.deliveryStatus = "Entregado";
      sale.deliveredAt = new Date().toISOString();
      moveSaleStock(data, sale, -1);
      saleEvent(data, sale, "Entrega confirmada");
      return sale;
    }
    if (action === "cancel") {
      if (sale.deliveryStatus === "Entregado") moveSaleStock(data, sale, 1);
      sale.status = "Anulada";
      sale.cancelReason = (request.input as { reason: string | null }).reason;
      sale.cancelledAt = new Date().toISOString();
      const plan = data.plans.find((item) => item.saleId === sale.id);
      if (plan) {
        plan.cancelledAt = sale.cancelledAt;
        plan.status = "Anulado";
      }
      data.settlements = data.settlements.filter(
        (item) => item.saleId !== sale.id,
      );
      saleEvent(data, sale, "Venta anulada");
      return sale;
    }
    throw new DemoError("Operación de venta no disponible.", 404);
  }
  const input = request.input as SaleInput;
  const existing = data.sales.find(
    (sale) => input.operationId && sale.operationId === input.operationId,
  );
  if (existing) return existing;
  const { payment, items, costAmountCents, quote } = prepareSale(data, input);
  if (
    input.expectedPricingFingerprint &&
    input.expectedPricingFingerprint !== quote.pricing.fingerprint
  ) {
    throw new DemoError(
      "El precio cambió. Revisá el total y volvé a confirmar.",
      409,
    );
  }
  if (
    payment?.cashHandling &&
    (quote.cashReceivedAmountCents === null ||
      quote.cashShortfallAmountCents > 0)
  ) {
    throw new DemoError("Ingresá efectivo suficiente para esta venta.");
  }
  const customer = input.customerId
    ? findById(data.customers, input.customerId, "Cliente")
    : null;
  const date = new Date().toISOString();
  const sale: DemoSale = {
    ...quote,
    id: crypto.randomUUID(),
    number: `DEMO-${String(++data.saleSequence).padStart(4, "0")}`,
    date,
    status: "Confirmada",
    deliveryStatus: input.deliveryStatus,
    costAmountCents,
    deliveredAt: input.deliveryStatus === "Entregado" ? date : undefined,
    cancelReason: null,
    pricingSnapshot: quote.pricing,
    paymentMethodId: payment?.id ?? null,
    payment: payment?.name ?? "Cuotas directas",
    paymentTerms: input.paymentTerms ?? "Immediate",
    customerId: customer?.id,
    customerName: customer?.name ?? input.customerName ?? null,
    customerPhone: customer?.phone ?? input.customerPhone ?? null,
    items,
    operationId: input.operationId,
    allowNegativeStock: input.allowNegativeStock,
  };
  if (sale.deliveryStatus === "Entregado") moveSaleStock(data, sale, -1);
  data.sales.unshift(sale);
  if (sale.finance?.paymentTerms === "DirectInstallments" && customer) {
    const plan = addPlan(
      data,
      crypto.randomUUID(),
      customer,
      `Venta ${sale.number}`,
      sale.finance.installments,
      sale,
    );
    const amountCents = sale.finance.upfrontAmountCents;
    if (amountCents > 0) {
      const upfrontPayment = findById(
        data.settings.paymentMethods,
        input.directPlan?.upfrontPaymentMethodId ?? "",
        "Medio de cobro",
      );
      const cashReceivedAmountCents =
        input.directPlan?.upfrontCashReceivedAmountCents;
      data.collections.unshift({
        id: crypto.randomUUID(),
        operationId: sale.id,
        customerId: customer.id,
        date,
        amountCents,
        paymentMethodName: upfrontPayment.name,
        allocations: [],
        cashReceivedAmountCents,
        changeAmountCents:
          cashReceivedAmountCents === undefined
            ? undefined
            : cashReceivedAmountCents - amountCents,
        references: [
          {
            kind: "Upfront",
            saleId: sale.id,
            saleNumber: sale.number,
            planId: plan.id,
            title: plan.title,
            amountCents,
            installments: [],
          },
        ],
      });
    }
  }
  if (sale.finance?.cardPlan)
    saveSettlements(data, sale, sale.finance.cardPlan);
  saleEvent(data, sale, "Venta confirmada");
  return sale;
}
