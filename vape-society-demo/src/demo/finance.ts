import type {
  CardPlanInput,
  CardSettlementRow,
  CollectionInput,
  CollectionReference,
  CollectionsSummary,
  Customer,
  CustomerAccount,
  FinanceInstallment,
  FinancialReceipt,
  InstallmentRow,
  RefundInput,
  RefundSourceRow,
  SaleFinance,
} from "@/lib/collections";
import { formatDateInputAR } from "@/lib/formatters";
import type { DemoData, DemoRequest, DemoSale } from "./model";
import {
  addEvent,
  calendarDate,
  DemoError,
  findById,
  includesText,
  page,
  sum,
} from "./shared";

export function monthlyInstallments(
  total: number,
  count: number,
  firstDueDate: string,
): FinanceInstallment[] {
  const [year, month, day] = firstDueDate.split("-").map(Number);
  const base = Math.floor(total / count);
  return Array.from({ length: count }, (_, index) => {
    const lastDay = new Date(Date.UTC(year, month + index, 0)).getUTCDate();
    const dueDate = new Date(
      Date.UTC(year, month + index - 1, Math.min(day, lastDay)),
    )
      .toISOString()
      .slice(0, 10);
    return {
      number: index + 1,
      dueDate,
      amountCents: index === count - 1 ? total - base * index : base,
    };
  });
}

export function addPlan(
  data: DemoData,
  id: string,
  customer: Customer,
  title: string,
  installments: FinanceInstallment[],
  sale?: DemoSale,
) {
  const plan = {
    id,
    customerId: customer.id,
    title,
    saleId: sale?.id ?? null,
    status: "Activo",
    totalAmountCents: sum(installments, (item) => item.amountCents),
  };
  data.plans.unshift(plan);
  const rows = installments.map(
    (item): InstallmentRow => ({
      ...item,
      id: crypto.randomUUID(),
      planId: id,
      title,
      customerId: customer.id,
      customerName: customer.name,
      saleId: sale?.id ?? null,
      saleNumber: sale?.number ?? null,
      paidAmountCents: 0,
      remainingAmountCents: item.amountCents,
      status: "Pendiente",
    }),
  );
  data.installments.push(...rows);
  return plan;
}

function installmentRows(data: DemoData) {
  return data.installments.map((item): InstallmentRow => {
    const customer = data.customers.find(
      (customer) => customer.id === item.customerId,
    );
    const paidAmountCents = sum(
      data.collections
        .filter((entry) => !entry.reversedAt)
        .flatMap((entry) => entry.allocations),
      (allocation) =>
        allocation.installmentId === item.id ? allocation.amountCents : 0,
    );
    const cancelled = data.plans.some(
      (plan) => plan.id === item.planId && plan.cancelledAt,
    );
    const remainingAmountCents = cancelled
      ? 0
      : item.amountCents - paidAmountCents;
    const status = cancelled
      ? "Anulada"
      : !remainingAmountCents
        ? "Pagada"
        : item.dueDate < formatDateInputAR()
          ? "Vencida"
          : paidAmountCents
            ? "Parcial"
            : "Pendiente";
    return {
      ...item,
      customerName: customer?.name ?? item.customerName,
      paidAmountCents,
      remainingAmountCents,
      status,
    };
  });
}

export function settlementSchedule(
  rows: CardPlanInput["settlements"],
  total: number,
) {
  if (rows.length && sum(rows, (row) => row.grossAmountCents) !== total) {
    throw new DemoError(
      "El bruto de las acreditaciones debe coincidir con el total.",
    );
  }
  return rows.map((row, index) => ({
    ...row,
    number: index + 1,
    netAmountCents: row.grossAmountCents - row.feeAmountCents,
  }));
}

export function saveSettlements(
  data: DemoData,
  sale: DemoSale,
  cardPlan: NonNullable<SaleFinance["cardPlan"]>,
) {
  const rows = cardPlan.settlements.length
    ? cardPlan.settlements
    : [
        {
          number: 1,
          dueDate: null,
          grossAmountCents: sale.totalAmountCents,
          feeAmountCents: null,
          netAmountCents: null,
        },
      ];
  data.settlements = data.settlements.filter((item) => item.saleId !== sale.id);
  data.settlements.unshift(
    ...rows.map(
      (row): CardSettlementRow => ({
        ...row,
        id: crypto.randomUUID(),
        saleId: sale.id,
        saleNumber: sale.number,
        customerId: sale.customerId ?? null,
        customerName: sale.customerName ?? null,
        processor: cardPlan.processor,
        reference: cardPlan.reference ?? null,
        schedulePending: row.dueDate === null,
        creditedGrossAmountCents: 0,
        creditedNetAmountCents: 0,
        cancelledGrossAmountCents: 0,
        remainingGrossAmountCents: row.grossAmountCents,
        remainingNetAmountCents: row.netAmountCents,
        status: row.dueDate ? "Pendiente" : "Por completar",
        accreditations: [],
      }),
    ),
  );
}

function settlementView(row: CardSettlementRow): CardSettlementRow {
  const entries = row.accreditations.filter((item) => !item.reversedAt);
  const creditedGrossAmountCents = sum(
    entries,
    (item) => item.grossAmountCents,
  );
  const creditedNetAmountCents = sum(entries, (item) => item.netAmountCents);
  const remainingGrossAmountCents =
    row.grossAmountCents -
    creditedGrossAmountCents -
    row.cancelledGrossAmountCents;
  const remainingNetAmountCents =
    row.netAmountCents === null
      ? null
      : Math.max(0, row.netAmountCents - creditedNetAmountCents);
  const status = row.schedulePending
    ? "Por completar"
    : !remainingGrossAmountCents
      ? "Acreditada"
      : creditedGrossAmountCents
        ? "Parcial"
        : "Pendiente";
  return {
    ...row,
    creditedGrossAmountCents,
    creditedNetAmountCents,
    remainingGrossAmountCents,
    remainingNetAmountCents,
    status,
  };
}

function customerBalance(
  data: DemoData,
  customerId: string,
  rows = installmentRows(data),
) {
  const installments = rows.filter((item) => item.customerId === customerId);
  const settlements = data.settlements
    .filter((item) => item.customerId === customerId)
    .map(settlementView);
  return {
    balanceAmountCents: sum(installments, (item) => item.remainingAmountCents),
    overdueAmountCents: sum(installments, (item) =>
      item.status === "Vencida" ? item.remainingAmountCents : 0,
    ),
    cardPendingAmountCents: sum(
      settlements,
      (item) => item.remainingNetAmountCents ?? 0,
    ),
    cardUnscheduledAmountCents: sum(settlements, (item) =>
      item.schedulePending ? item.remainingGrossAmountCents : 0,
    ),
  };
}

export function customersRequest(data: DemoData, request: DemoRequest) {
  const {
    method,
    path: [, id, action, planId],
    query,
  } = request;
  if (method === "GET") {
    const rows = installmentRows(data);
    if (action === "account") {
      const customer = findById(data.customers, id, "Cliente");
      return {
        customer,
        installments: rows.filter((item) => item.customerId === id),
        plans: data.plans.filter((item) => item.customerId === id),
        collections: data.collections.filter((item) => item.customerId === id),
        refunds: data.refunds.filter((entry) =>
          entry.saleId
            ? data.sales.some(
                (sale) => sale.id === entry.saleId && sale.customerId === id,
              )
            : data.plans.some(
                (plan) => plan.id === entry.planId && plan.customerId === id,
              ),
        ),
        sales: data.sales.filter((sale) => sale.customerId === id),
        ...customerBalance(data, id, rows),
      } satisfies CustomerAccount;
    }
    const items = data.customers
      .filter((item) => item.active || query.get("includeInactive") === "true")
      .filter((item) => includesText(query.get("q"), item.name, item.phone))
      .map((item) => ({ ...item, ...customerBalance(data, item.id, rows) }))
      .filter((item) => {
        const status = query.get("debtStatus");
        if (status === "withDebt") return item.balanceAmountCents > 0;
        if (status === "overdue") return item.overdueAmountCents > 0;
        return true;
      });
    return page(items, query);
  }
  if (action === "opening-balances") {
    const customer = findById(data.customers, id, "Cliente");
    const input = request.input as {
      operationId: string;
      title: string;
      totalAmountCents: number;
      installmentCount: number;
      firstDueDate: string;
    };
    const existing = data.plans.find((plan) => plan.id === input.operationId);
    if (existing) return existing;
    const plan = addPlan(
      data,
      input.operationId,
      customer,
      input.title,
      monthlyInstallments(
        input.totalAmountCents,
        input.installmentCount,
        input.firstDueDate,
      ),
    );
    addEvent(data, {
      type: "customers",
      title: "Saldo anterior registrado",
      description: customer.name,
      entityId: customer.id,
      amountCents: input.totalAmountCents,
    });
    return plan;
  }
  if (action === "plans") {
    const plan = findById(data.plans, planId, "Plan");
    plan.cancelledAt = new Date().toISOString();
    plan.status = "Anulado";
    return plan;
  }
  const input = request.input as Partial<Customer> & { name: string };
  const now = new Date().toISOString();
  const customer = id
    ? findById(data.customers, id, "Cliente")
    : {
        name: input.name,
        id: crypto.randomUUID(),
        phone: null,
        notes: null,
        active: true,
        createdAt: now,
        updatedAt: now,
      };
  Object.assign(customer, input, { updatedAt: now });
  if (!id) data.customers.unshift(customer);
  addEvent(data, {
    type: "customers",
    title: id ? "Cliente actualizado" : "Cliente creado",
    description: customer.name,
    entityId: customer.id,
  });
  return customer;
}

function accountRefunds(data: DemoData): RefundSourceRow[] {
  const activeCollections = data.collections.filter(
    (entry) => !entry.reversedAt,
  );
  const sources = [
    ...data.sales
      .filter(
        (sale) =>
          sale.status === "Anulada" && sale.paymentTerms !== "CardInstallments",
      )
      .map((sale) => ({
        saleId: sale.id,
        planId: null,
        customerId: sale.customerId ?? null,
        customerName: sale.customerName ?? null,
        title: `Venta ${sale.number}`,
        paymentTerms: sale.paymentTerms ?? null,
        amount:
          sale.paymentTerms === "DirectInstallments"
            ? sum(
                activeCollections.flatMap((item) => item.references ?? []),
                (ref) => (ref.saleId === sale.id ? ref.amountCents : 0),
              )
            : sale.totalAmountCents,
      })),
    ...data.plans
      .filter((plan) => !plan.saleId && plan.cancelledAt)
      .map((plan) => ({
        saleId: null,
        planId: plan.id,
        customerId: plan.customerId,
        customerName:
          data.customers.find((item) => item.id === plan.customerId)?.name ??
          null,
        title: plan.title,
        paymentTerms: null,
        amount: sum(
          activeCollections.flatMap((item) => item.references ?? []),
          (ref) => (ref.planId === plan.id ? ref.amountCents : 0),
        ),
      })),
  ];
  return sources
    .filter((source) => source.amount > 0)
    .map(({ amount, ...source }) => {
      const refunds = data.refunds.filter(
        (item) =>
          (source.saleId && item.saleId === source.saleId) ||
          (source.planId && item.planId === source.planId),
      );
      const refundedAmountCents = sum(
        refunds.filter((item) => !item.reversedAt),
        (item) => item.amountCents,
      );
      return {
        ...source,
        refundableAmountCents: amount,
        refunds,
        refundedAmountCents,
        pendingAmountCents: amount - refundedAmountCents,
      };
    });
}

export function collectionsRequest(data: DemoData, request: DemoRequest) {
  const {
    method,
    path: [, id, action, refundAction],
    query,
  } = request;
  const customerId = query.get("customerId");
  const month = query.get("month");
  if (method === "GET") {
    const rows = installmentRows(data).filter(
      (item) => !customerId || item.customerId === customerId,
    );
    const sources = accountRefunds(data).filter(
      (item) => !customerId || item.customerId === customerId,
    );
    if (id === "summary") {
      const settlements = data.settlements
        .filter((item) => !customerId || item.customerId === customerId)
        .map(settlementView);
      const collections = data.collections.filter(
        (item) =>
          (!customerId || item.customerId === customerId) &&
          (!month || calendarDate(item.date).startsWith(month)) &&
          !item.reversedAt,
      );
      return {
        customerDebtAmountCents: sum(rows, (item) => item.remainingAmountCents),
        overdueAmountCents: sum(rows, (item) =>
          item.status === "Vencida" ? item.remainingAmountCents : 0,
        ),
        monthCommitmentsAmountCents: sum(rows, (item) =>
          !month || item.dueDate.startsWith(month)
            ? item.remainingAmountCents
            : 0,
        ),
        cardPendingAmountCents: sum(
          settlements,
          (item) => item.remainingNetAmountCents ?? 0,
        ),
        cardUnscheduledAmountCents: sum(settlements, (item) =>
          item.schedulePending ? item.remainingGrossAmountCents : 0,
        ),
        collectedAmountCents: sum(collections, (item) => item.amountCents),
        refundedAmountCents: sum(
          sources.flatMap((item) => item.refunds),
          (item) =>
            !item.reversedAt &&
            (!month || calendarDate(item.date).startsWith(month))
              ? item.amountCents
              : 0,
        ),
        pendingRefundAmountCents: sum(
          sources,
          (item) => item.pendingAmountCents,
        ),
      } satisfies CollectionsSummary;
    }
    if (refundAction === "receipt" || action === "receipt") {
      const financialReceipt = {
        business: data.settings.business,
        receipt: data.settings.receipt,
        legend: "Comprobante de demostración",
      };
      if (id === "refunds")
        return {
          ...financialReceipt,
          refund: findById(data.refunds, action, "Reintegro"),
        } satisfies FinancialReceipt;
      const collection = findById(data.collections, id, "Cobro");
      return {
        ...financialReceipt,
        collection: {
          ...collection,
          customerName: findById(
            data.customers,
            collection.customerId,
            "Cliente",
          ).name,
        },
        allocations: collection.allocations.map(
          ({ installmentId, amountCents }) => {
            const item = findById(data.installments, installmentId, "Cuota");
            return {
              amountCents,
              installment: {
                number: item.number,
                dueDate: item.dueDate,
                plan: { title: item.title },
              },
            };
          },
        ),
      } satisfies FinancialReceipt;
    }
    if (id === "refunds")
      return page(
        sources.filter(
          (item) =>
            includesText(query.get("q"), item.title, item.customerName) &&
            (!query.get("status") ||
              query.get("status") ===
                (item.pendingAmountCents === 0
                  ? "Reintegrado"
                  : item.refundedAmountCents > 0
                    ? "Parcial"
                    : "Pendiente")),
        ),
        query,
      );
    return page(
      rows.filter(
        (item) =>
          (!month || item.dueDate.startsWith(month)) &&
          (!query.get("status") || item.status === query.get("status")) &&
          includesText(
            query.get("q"),
            item.customerName,
            item.title,
            item.saleNumber,
          ),
      ),
      query,
    );
  }

  if (action === "reverse" || refundAction === "reverse") {
    const entry =
      id === "refunds"
        ? findById(data.refunds, action, "Reintegro")
        : findById(data.collections, id, "Cobro");
    entry.reversedAt = new Date().toISOString();
    return entry;
  }
  if (id === "refunds") {
    const input = request.input as RefundInput;
    const existing = data.refunds.find(
      (item) => item.operationId === input.operationId,
    );
    if (existing) return existing;
    const source = accountRefunds(data).find((item) =>
      input.saleId
        ? input.saleId === item.saleId
        : input.planId === item.planId,
    );
    if (
      !source ||
      source.pendingAmountCents < input.amountCents ||
      input.cancellations?.length
    ) {
      throw new DemoError(
        "No hay saldo reintegrable para esa operación en la demo.",
      );
    }
    const entry = {
      ...input,
      id: input.operationId,
      paymentMethodName: data.settings.paymentMethods.find(
        (item) => item.id === input.paymentMethodId,
      )?.name,
    };
    data.refunds.unshift(entry);
    addEvent(data, {
      type: "collections",
      title: "Reintegro registrado",
      description: source.title,
      entityId: entry.id,
      amountCents: entry.amountCents,
    });
    return entry;
  }
  const input = request.input as CollectionInput;
  const existing = data.collections.find(
    (item) => item.operationId === input.operationId,
  );
  if (existing) return existing;
  const customer = findById(data.customers, input.customerId, "Cliente");
  const payment = findById(
    data.settings.paymentMethods,
    input.paymentMethodId,
    "Medio de pago",
  );
  const installments = installmentRows(data);
  const references: CollectionReference[] = input.allocations.map(
    (allocation) => {
      const row = findById(installments, allocation.installmentId, "Cuota");
      if (
        row.customerId !== customer.id ||
        allocation.amountCents > row.remainingAmountCents
      ) {
        throw new DemoError("El cobro supera el saldo de la cuota.");
      }
      return {
        kind: row.saleId ? "Sale" : "OpeningBalance",
        saleId: row.saleId,
        saleNumber: row.saleNumber ?? null,
        planId: row.planId,
        title: row.title,
        amountCents: allocation.amountCents,
        installments: [
          { number: row.number, amountCents: allocation.amountCents },
        ],
      };
    },
  );
  const entry = {
    ...input,
    id: input.operationId,
    paymentMethodName: payment.name,
    references,
    changeAmountCents:
      input.cashReceivedAmountCents === undefined
        ? undefined
        : input.cashReceivedAmountCents - input.amountCents,
  };
  data.collections.unshift(entry);
  addEvent(data, {
    type: "collections",
    title: "Cobro registrado",
    description: customer.name,
    entityId: entry.id,
    amountCents: entry.amountCents,
  });
  return entry;
}

export function cardsRequest(data: DemoData, request: DemoRequest) {
  const {
    method,
    path: [, id, action, subaction],
    query,
  } = request;
  if (method === "GET") {
    const rows = data.settlements
      .map(settlementView)
      .filter(
        (item) =>
          (!query.get("customerId") ||
            item.customerId === query.get("customerId")) &&
          (!query.get("status") || item.status === query.get("status")) &&
          (!query.get("month") ||
            item.schedulePending ||
            item.dueDate?.startsWith(query.get("month")!)) &&
          includesText(
            query.get("q"),
            item.processor,
            item.saleNumber,
            item.customerName,
          ),
      );
    return page(rows, query);
  }
  if (id === "sales" && subaction === "schedule") {
    const sale = findById(data.sales, action, "Venta");
    if (!sale.finance?.cardPlan)
      throw new DemoError("La venta no tiene plan de tarjeta.");
    const input = request.input as {
      settlements: CardPlanInput["settlements"];
    };
    sale.finance.cardPlan.settlements = settlementSchedule(
      input.settlements,
      sale.totalAmountCents,
    );
    saveSettlements(data, sale, sale.finance.cardPlan);
    return sale.finance.cardPlan;
  }
  if (id === "accreditations" && subaction === "reverse") {
    const row = data.settlements.find((item) =>
      item.accreditations.some((entry) => entry.id === action),
    );
    if (!row) throw new DemoError("Acreditación no encontrada.", 404);
    const entry = findById(row.accreditations, action, "Acreditación");
    entry.reversedAt = new Date().toISOString();
    return entry;
  }
  const row = findById(data.settlements, id, "Acreditación");
  const input = request.input as {
    operationId: string;
    date: string;
    grossAmountCents: number;
    feeAmountCents: number;
  };
  const existing = row.accreditations.find(
    (item) => item.id === input.operationId,
  );
  if (existing) return existing;
  if (
    row.schedulePending ||
    input.grossAmountCents > settlementView(row).remainingGrossAmountCents ||
    input.feeAmountCents > input.grossAmountCents
  ) {
    throw new DemoError("Revisá el saldo y la comisión de la acreditación.");
  }
  const entry = {
    ...input,
    id: input.operationId,
    netAmountCents: input.grossAmountCents - input.feeAmountCents,
  };
  row.accreditations.unshift(entry);
  return entry;
}
