"use server";

import { redirect } from "next/navigation";
import { reportPayment, requestExtension } from "@/lib/invoices";
import { requestOrigin } from "@/lib/origin";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim().slice(0, 500);

export async function reportPaymentAction(f: FormData) {
  const token = str(f, "token");
  await reportPayment(token, str(f, "note"), await requestOrigin());
  redirect(`/i/${token}?done=paid`);
}

export async function requestExtensionAction(f: FormData) {
  const token = str(f, "token");
  const date = str(f, "date");
  await requestExtension(token, /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : "", str(f, "note"), await requestOrigin());
  redirect(`/i/${token}?done=extension`);
}
