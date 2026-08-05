const PAYMENT_METHOD_LABELS = {
  COD: "COD",
  ONLINE: "Online (Razorpay)",
  UPI: "UPI",
  UPI_PERSONAL: "UPI (Personal)",
  CARD: "Card",
  CASH: "Cash",
  SPLIT: "Split payment",
};

export function paymentMethodLabel(method) {
  return PAYMENT_METHOD_LABELS[method] ?? method;
}

// order.splitPayments is [{ method, amount }, ...], only present when paymentMethod is SPLIT.
export function splitPaymentSummary(splitPayments) {
  if (!splitPayments?.length) return "";
  return splitPayments.map((s) => `${paymentMethodLabel(s.method)} ₹${Number(s.amount).toFixed(0)}`).join(" + ");
}
