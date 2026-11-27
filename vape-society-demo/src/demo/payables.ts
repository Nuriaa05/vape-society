import { formatDateInputAR } from "@/lib/formatters";
import type {
  SupplierAccount,
  SupplierDebtSummary,
  SupplierFinancialEntry,
  SupplierPayable,
} from "@/lib/supplier-credit";
import type { DemoData, DemoRequest } from "./model";
import {
  addEvent,
  DemoError,
  findById,
  includesText,
  page,
  sum,
} from "./shared";

export function payableView(payable: SupplierPayable): SupplierPayable {
  const paid = sum(
    payable.payments.filter((item) => !item.reversedAt),
    (item) => item.amountCents,
  );
  const refunded = sum(
    payable.refunds.filter((item) => !item.reversedAt),
    (item) => item.amountCents,
  );
  const balanceCents = payable.cancelledAt ? 0 : payable.amountCents - paid;
  const status = payable.cancelledAt
    ? "Anulada"
    : !balanceCents
      ? "Pagada"
      : payable.dueDate < formatDateInputAR()
        ? "Vencida"
        : "Pendiente";
  return {
    ...payable,
    status,
    balanceCents,
    refundPendingCents: payable.cancelledAt ? paid - refunded : 0,
  };
}

export function payableSummary(
  rows: SupplierPayable[],
  month = formatDateInputAR().slice(0, 7),
): SupplierDebtSummary {
  return {
    balanceCents: sum(rows, (item) => item.balanceCents),
    overdueCents: sum(rows, (item) =>
      item.status === "Vencida" ? item.balanceCents : 0,
    ),
    dueThisMonthCents: sum(rows, (item) =>
      item.dueDate.startsWith(month) ? item.balanceCents : 0,
    ),
    paidAmountCents: sum(
      rows.flatMap((item) => item.payments),
      (item) =>
        !item.reversedAt && item.date.startsWith(month) ? item.amountCents : 0,
    ),
    refundPendingCents: sum(rows, (item) => item.refundPendingCents),
  };
}

export function payablesRequest(data: DemoData, request: DemoRequest) {
  const {
    method,
    path: [, id, action, reverse],
    query,
  } = request;
  if (method === "GET") {
    const rows = data.payables.map(payableView);
    const supplierId = query.get("supplierId");
    const filtered = rows.filter(
      (item) => !supplierId || item.supplierId === supplierId,
    );
    const month = query.get("month") ?? undefined;
    if (id === "summary") return payableSummary(filtered, month);
    if (id === "account") {
      const supplier = findById(data.suppliers, action, "Proveedor");
      const payables = rows.filter((item) => item.supplierId === supplier.id);
      return {
        supplier,
        payables,
        ...payableSummary(payables),
      } satisfies SupplierAccount;
    }
    return page(
      filtered.filter(
        (item) =>
          (!query.get("status") || item.status === query.get("status")) &&
          (!month || item.dueDate.startsWith(month)) &&
          includesText(query.get("q"), item.title, item.supplierName),
      ),
      query,
    );
  }
  if (id === "opening") {
    const input = request.input as Pick<
      SupplierPayable,
      "supplierId" | "title" | "amountCents" | "dueDate"
    > & { operationId: string };
    const existing = data.payables.find(
      (item) => item.id === input.operationId,
    );
    if (existing) return payableView(existing);
    const supplier = findById(data.suppliers, input.supplierId, "Proveedor");
    const payable: SupplierPayable = {
      ...input,
      id: input.operationId,
      supplierName: supplier.name,
      purchaseId: null,
      status: "Pendiente",
      balanceCents: input.amountCents,
      refundPendingCents: 0,
      payments: [],
      refunds: [],
    };
    data.payables.unshift(payable);
    addEvent(data, {
      type: "suppliers",
      title: "Saldo de proveedor registrado",
      description: supplier.name,
      entityId: supplier.id,
      amountCents: payable.amountCents,
    });
    return payableView(payable);
  }

  if ((id === "payments" || id === "refunds") && reverse === "reverse") {
    const payable = data.payables.find((item) =>
      item[id].some((entry) => entry.id === action),
    );
    if (!payable) throw new DemoError("Movimiento no encontrado.", 404);
    const entry = findById(payable[id], action, "Movimiento");
    if (id === "payments" && payable.refunds.some((item) => !item.reversedAt)) {
      throw new DemoError("Revertí primero los reintegros de este pago.");
    }
    entry.reversedAt = new Date().toISOString();
    entry.reversalReason = (request.input as { reason: string }).reason;
    return entry;
  }

  const payable = findById(data.payables, id, "Deuda");
  if (action === "cancel") {
    if (payable.purchaseId)
      throw new DemoError("Anulá la compra asociada desde Compras.");
    payable.cancelledAt = new Date().toISOString();
    payable.cancelReason = (request.input as { reason: string }).reason;
    return payableView(payable);
  }
  if (action === "payments" || action === "refunds") {
    const input = request.input as Pick<
      SupplierFinancialEntry,
      "date" | "method" | "reference"
    > & { operationId: string };
    const existing = payable[action].find(
      (item) => item.id === input.operationId,
    );
    if (existing) return existing;
    const current = payableView(payable);
    const amountCents =
      action === "payments" ? current.balanceCents : current.refundPendingCents;
    if (amountCents <= 0) throw new DemoError("No hay saldo para registrar.");
    const entry = { ...input, id: input.operationId, amountCents };
    payable[action].unshift(entry);
    addEvent(data, {
      type: "suppliers",
      title:
        action === "payments" ? "Pago a proveedor" : "Reintegro de proveedor",
      description: payable.supplierName,
      entityId: payable.supplierId,
      amountCents,
    });
    return entry;
  }
  throw new DemoError("Operación de proveedor no disponible.", 404);
}
