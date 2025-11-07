// in client/src/apiPayments.js
import api from "./api";

export async function createPaymentOnServer({ orderId, amount, file }) {
  const form = new FormData();
  form.append("orderId", orderId);
  form.append("amount", String(amount));
  if (file) form.append("screenshot", file, file.name);
  const res = await api.post("/api/payments", form, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  return res.data;
}
