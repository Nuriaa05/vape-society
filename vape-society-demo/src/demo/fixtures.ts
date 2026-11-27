import { formatDateInputAR } from "@/lib/formatters";
import type { DemoData, DemoProduct, DemoSale } from "./model";
import { demoDate, shiftDay } from "./shared";

function product(
  id: string,
  name: string,
  categoryId: string,
  stock: number,
  cost: number,
  price: number,
  supplierId = "horizonte",
): DemoProduct {
  return {
    id,
    name,
    categoryId,
    supplierId,
    barcode: `VS-${id.slice(1).padStart(3, "0")}`,
    physicalStock: stock,
    costAmountCents: cost * 100,
    priceAmountCents: price * 100,
    marginPct: Math.round((price / cost - 1) * 100),
    minStock: 5,
    paidQty: Math.min(stock, 10),
    creditQty: 0,
    archived: id === "p9",
  };
}

export function createDemoData(): DemoData {
  const today = formatDateInputAR();
  const date = (days: number, time?: string) =>
    demoDate(shiftDay(today, days), time);
  const supplier = { id: "horizonte", name: "Distribuidora Horizonte" };
  const products = [
    product("p1", "Pod Menta Polar", "pods", 24, 13500, 22000),
    product("p2", "Pod Sandía Ice", "pods", 15, 13500, 22000),
    product(
      "p3",
      "Líquido Frutos Rojos",
      "liquidos",
      18,
      4200,
      7500,
      "circuito",
    ),
    product(
      "p4",
      "Resistencia Mesh 0,8 Ω",
      "accesorios",
      4,
      3500,
      5900,
      "circuito",
    ),
    product(
      "p5",
      "Cartucho Recargable 2 ml",
      "accesorios",
      0,
      4800,
      8100,
      "circuito",
    ),
    product("p6", "Cable USB-C", "accesorios", 12, 2100, 3900, "local"),
    product("p7", "Pod Mango Glacial", "pods", 10, 14200, 23500),
    product("p8", "Líquido Uva Ice", "liquidos", 7, 4200, 7500, "circuito"),
    product("p9", "Pod Citrus", "pods", 0, 12000, 18900),
  ];
  const paymentMethods = [
    {
      id: "cash",
      name: "Efectivo",
      cashHandling: true,
      collectionEligible: true,
      surchargeBasisPoints: 0,
    },
    {
      id: "transfer",
      name: "Transferencia",
      cashHandling: false,
      collectionEligible: true,
      surchargeBasisPoints: 0,
    },
    {
      id: "qr",
      name: "QR",
      cashHandling: false,
      collectionEligible: true,
      surchargeBasisPoints: 0,
    },
    {
      id: "card",
      name: "Tarjeta débito",
      cashHandling: false,
      collectionEligible: false,
      surchargeBasisPoints: 250,
    },
    {
      id: "credit",
      name: "Tarjeta crédito",
      cashHandling: false,
      collectionEligible: false,
      surchargeBasisPoints: 250,
      supportsInstallments: true,
    },
  ].map((method) => ({ ...method, enabled: true }));
  const sales: DemoSale[] = [
    { day: -26, product: 0, qty: 2, method: 1 },
    { day: -18, product: 2, qty: 3, method: 0 },
    { day: -12, product: 1, qty: 1, method: 2 },
    { day: -6, product: 6, qty: 2, method: 1 },
    { day: -3, product: 7, qty: 3, method: 0 },
    { day: -1, product: 3, qty: 2, method: 1 },
    { day: 0, product: 0, qty: 2, method: 0 },
    { day: 0, product: 1, qty: 1, method: 1 },
  ].map((row, index) => {
    const item = products[row.product];
    const method = paymentMethods[row.method];
    const id = `seed-sale-${index + 1}`;
    const number = `DEMO-${String(index + 1).padStart(4, "0")}`;
    const soldAt = date(row.day, index % 2 ? "15:00" : "10:00");
    const total = item.priceAmountCents * row.qty;
    return {
      id,
      number,
      date: soldAt,
      deliveredAt: index === 7 ? undefined : soldAt,
      deliveryStatus: index === 7 ? "Pendiente" : "Entregado",
      status: "Confirmada",
      paymentMethodId: method.id,
      payment: method.name,
      paymentTerms: "Immediate",
      customerId: index % 3 === 0 ? "martina" : null,
      customerName: index % 3 === 0 ? "Martina Vega" : null,
      cancelReason: null,
      costAmountCents: item.costAmountCents * row.qty,
      totalAmountCents: total,
      subtotalAmountCents: total,
      netAmountCents: total,
      cashReceivedAmountCents: method.cashHandling ? total : null,
      changeAmountCents: method.cashHandling ? 0 : null,
      items: [
        {
          id: `${id}-item`,
          itemType: "Product",
          productId: item.id,
          productName: item.name,
          name: item.name,
          barcode: item.barcode ?? "",
          qty: row.qty,
          unitPriceAmountCents: item.priceAmountCents,
          lineTotalAmountCents: total,
        },
      ],
    };
  });
  const comboItems = products.slice(0, 2).map((item) => ({
    productId: item.id,
    productName: item.name,
    barcode: item.barcode,
    qty: 1,
  }));
  return {
    settings: {
      business: { name: "Vape Society Demo", address: "", cuit: "", phone: "" },
      receipt: { header: "Vape Society Demo", footer: "Gracias por tu visita" },
      defaultMargin: 60,
      comboTicketMode: "ComboWithComponents",
      categories: [
        { id: "pods", name: "Pods" },
        { id: "liquidos", name: "Líquidos" },
        { id: "accesorios", name: "Accesorios" },
      ],
      paymentMethods,
    },
    products,
    combos: [
      {
        id: "duo",
        barcode: "VS-KIT-001",
        name: "Kit Dúo Menta y Sandía",
        priceAmountCents: 4000000,
        productsTotalAmountCents: 4400000,
        discountAmountCents: 400000,
        archived: false,
        items: comboItems,
      },
    ],
    suppliers: [
      {
        ...supplier,
        phone: "",
        email: "horizonte@example.test",
        lastPurchase: shiftDay(today, -4),
        active: true,
        notes: "Proveedor de ejemplo para pods.",
      },
      {
        id: "circuito",
        name: "Circuito Vapor",
        phone: "",
        email: "circuito@example.test",
        lastPurchase: null,
        active: true,
        notes: "Líquidos y accesorios de ejemplo.",
      },
      {
        id: "local",
        name: "Local",
        phone: "",
        email: null,
        lastPurchase: null,
        active: true,
        notes: null,
      },
    ],
    coupons: [
      {
        id: "demo-discount",
        code: "DEMO10",
        discountType: "Percentage",
        discountBasisPoints: 1000,
        discountAmountCents: null,
        enabled: true,
      },
    ],
    priceLists: [
      {
        id: "general",
        name: "Lista general",
        isGeneral: true,
        active: true,
        tiers: [
          {
            minimumQty: 5,
            prices: [
              { itemType: "Product", itemId: "p1", priceAmountCents: 1970000 },
            ],
          },
        ],
      },
      {
        id: "comercios",
        name: "Mayorista",
        isGeneral: false,
        active: true,
        tiers: [
          {
            minimumQty: 3,
            prices: [
              { itemType: "Product", itemId: "p1", priceAmountCents: 1850000 },
              { itemType: "Product", itemId: "p2", priceAmountCents: 1850000 },
              { itemType: "Combo", itemId: "duo", priceAmountCents: 3600000 },
            ],
          },
        ],
      },
    ],
    customers: [
      { id: "martina", name: "Martina Vega" },
      { id: "alex", name: "Alex Ríos" },
      { id: "bruma", name: "Tienda Bruma", priceListId: "comercios" },
    ].map((customer) => ({
      ...customer,
      phone: null,
      notes: null,
      active: true,
      createdAt: date(-30),
      updatedAt: date(-30),
    })),
    sales: sales.reverse(),
    saleSequence: sales.length,
    purchases: [
      {
        id: "compra-demo",
        supplierId: supplier.id,
        supplier,
        date: date(-4),
        status: "Registrada",
        paymentCondition: "Pagada",
        paymentDate: shiftDay(today, -4),
        paymentMethod: "Transferencia",
        items: [
          {
            id: "compra-demo-p1",
            productId: "p1",
            productName: products[0].name,
            name: products[0].name,
            qty: 10,
            unitCostAmountCents: products[0].costAmountCents,
            lineTotalAmountCents: 13500000,
          },
        ],
        totalAmountCents: 13500000,
        cancelReason: null,
        cancelledAt: null,
      },
    ],
    movements: [
      {
        id: "movement-demo",
        date: date(-4),
        productId: "p1",
        productName: products[0].name,
        type: "Compra",
        qty: 10,
        sourceType: "Purchase",
        sourceId: "compra-demo",
        note: "Reposición de ejemplo",
        reversalOf: null,
        canReverse: false,
      },
    ],
    history: [
      ...sales.map((sale) => ({
        id: `history-${sale.id}`,
        occurredAt: sale.date,
        type: "sales" as const,
        title: `Venta ${sale.number}`,
        description: sale.items.map((item) => item.name).join(", "),
        entityId: sale.id,
        amountCents: sale.totalAmountCents,
        status: sale.deliveryStatus,
      })),
      {
        id: "history-compra-demo",
        occurredAt: date(-4),
        type: "purchases" as const,
        title: "Compra registrada",
        description: supplier.name,
        entityId: "compra-demo",
        amountCents: 13500000,
      },
    ].sort((a, b) => b.occurredAt.localeCompare(a.occurredAt)),
    payables: [
      {
        id: "deuda-demo",
        supplierId: supplier.id,
        supplierName: supplier.name,
        purchaseId: null,
        title: "Reposición a crédito",
        amountCents: 3600000,
        dueDate: shiftDay(today, 8),
        status: "Pendiente",
        balanceCents: 3600000,
        refundPendingCents: 0,
        payments: [],
        refunds: [],
      },
    ],
    plans: [
      {
        id: "plan-demo",
        customerId: "martina",
        title: "Saldo anterior de ejemplo",
        totalAmountCents: 2400000,
        status: "Activo",
        saleId: null,
      },
    ],
    installments: [-4, 25].map((offset, index) => ({
      id: `cuota-demo-${index + 1}`,
      planId: "plan-demo",
      number: index + 1,
      dueDate: shiftDay(today, offset),
      amountCents: 1200000,
      paidAmountCents: 0,
      remainingAmountCents: 1200000,
      status: index ? "Pendiente" : "Vencida",
      customerId: "martina",
      customerName: "Martina Vega",
      title: "Saldo anterior de ejemplo",
      saleId: null,
    })),
    collections: [],
    settlements: [],
    refunds: [],
  };
}
