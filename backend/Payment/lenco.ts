import { randomBytes } from "crypto";
import { Prisma } from "@prisma/client";
import dotenv from "dotenv";
import { prisma } from "../config/db";

// Ensure backend-only Lenco settings are available before this module captures them.
dotenv.config();

const LENCO_BASE_URL = (process.env.LENCO_BASE_URL || "https://api.lenco.co/access/v2").replace(/\/$/, "");
const LENCO_PUBLIC_KEY = process.env.LENCO_PUBLIC_KEY || "";
const LENCO_API_TOKEN = process.env.LENCO_API_TOKEN || process.env.LENCO_PRIVATE_KEY || "";
const LENCO_CURRENCY = (process.env.LENCO_CURRENCY || "ZMW").toUpperCase();

export const createLencoReference = () => `LICENSE-${Date.now()}-${randomBytes(5).toString("hex").toUpperCase()}`;

export const getLencoCheckoutConfig = () => ({ publicKey: LENCO_PUBLIC_KEY, currency: LENCO_CURRENCY });

const recordAt = (value: unknown): Record<string, unknown> | undefined =>
  value && typeof value === "object" ? value as Record<string, unknown> : undefined;

export const verifyLencoPayment = async (reference: string, expectedAmount: number, expectedCurrency: string) => {
  if (!LENCO_API_TOKEN) throw new Error("Lenco API token is not configured.");

  const response = await fetch(`${LENCO_BASE_URL}/collections/status/${encodeURIComponent(reference)}`, {
    method: "GET",
    headers: { Authorization: `Bearer ${LENCO_API_TOKEN}`, "Content-Type": "application/json" },
  });
  const payload = await response.json().catch(() => null) as unknown;
  if (!response.ok) {
    const root = recordAt(payload);
    throw new Error(String(root?.message || root?.error || `Lenco returned ${response.status}`));
  }

  const root = recordAt(payload);
  const data = recordAt(root?.data);
  const nestedData = recordAt(data?.data);
  const collection = recordAt(root?.collection);
  const records = [root, data, nestedData, collection].filter((value): value is Record<string, unknown> => Boolean(value));
  const paymentRecords = root?.data ? records.filter((record) => record !== root) : records;
  const statuses = paymentRecords.map((record) => record.status).filter(Boolean).map((value) => String(value).toLowerCase());
  if (!statuses.some((status) => ["successful", "success", "completed", "paid"].includes(status))) return false;

  const returnedReference = records.map((record) => record.reference).find((value) => typeof value === "string");
  if (returnedReference && returnedReference !== reference) throw new Error("Lenco payment reference did not match the order.");

  const amountValue = records.map((record) => record.amount).find((value) => value !== undefined);
  if (amountValue !== undefined) {
    const amount = Number(amountValue);
    if (!Number.isFinite(amount) || Math.abs(amount - expectedAmount) > 0.01) throw new Error("Lenco payment amount does not match the order.");
  }

  const currencyValue = records.map((record) => record.currency).find((value) => typeof value === "string");
  if (currencyValue && currencyValue.toUpperCase() !== expectedCurrency.toUpperCase()) throw new Error("Lenco payment currency does not match the order.");
  return true;
};

export const fulfillPaidSale = async (saleId: number) => prisma.$transaction(async (tx) => {
  const sale = await tx.sale.findUnique({ where: { id: saleId }, include: { app: true, key: true } });
  if (!sale) throw new Error("Purchase was not found.");
  if (sale.status === "PAID" && sale.key) return { sale, key: sale.key };

  let key;
  if (sale.keyId) {
    const existing = await tx.key.findUnique({ where: { id: sale.keyId } });
    if (!existing || existing.userId !== sale.userId || existing.appId !== sale.appId || existing.revoked) {
      throw new Error("The license cannot be renewed.");
    }
    const now = new Date();
    const baseDate = existing.expiresAt > now ? existing.expiresAt : now;
    key = await tx.key.update({
      where: { id: existing.id },
      data: { expiresAt: new Date(baseDate.getTime() + sale.app.durationDays * 24 * 60 * 60 * 1000) },
    });
  } else {
    const generated = `APP-${randomBytes(18).toString("hex").toUpperCase().match(/.{1,6}/g)?.join("-")}`;
    key = await tx.key.create({
      data: { key: generated, userId: sale.userId, appId: sale.appId, expiresAt: new Date(Date.now() + sale.app.durationDays * 24 * 60 * 60 * 1000) },
    });
  }

  await tx.sale.update({ where: { id: sale.id }, data: { status: "PAID", keyId: key.id } });
  return { sale: { ...sale, status: "PAID", keyId: key.id }, key };
}, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
