import { randomBytes } from "crypto";
import { Request, Response } from "express";
import { Prisma } from "@prisma/client";
import { prisma } from "../config/db";
import { AuthenticatedRequest } from "../middleware/auth";
import { sendMail } from "../utils/mail";
import { generateEmailLayout } from "../utils/emailTemplate";

const createLicenseKey = () => {
  const raw = randomBytes(18).toString("hex").toUpperCase();
  return `APP-${raw.match(/.{1,6}/g)?.join("-")}`;
};

const licenseStatus = (key: { revoked: boolean; expiresAt: Date }) => {
  if (key.revoked) return "REVOKED";
  return key.expiresAt > new Date() ? "ACTIVE" : "EXPIRED";
};

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (character) => {
  const entities: Record<string, string> = {
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  };
  return entities[character] ?? character;
});

export const listApps = async (_req: Request, res: Response) => {
  try {
    const apps = await prisma.app.findMany({
      where: { active: true },
      select: { id: true, name: true, slug: true, price: true, currency: true, durationDays: true, maxDevices: true },
      orderBy: { name: "asc" },
    });
    return res.json({ apps });
  } catch {
    return res.status(500).json({ message: "Unable to load products" });
  }
};

export const createApp = async (req: AuthenticatedRequest, res: Response) => {
  const { name, slug, price, currency = "ZMW", durationDays = 365, maxDevices = 1 } = req.body;
  if (typeof name !== "string" || !name.trim() || typeof slug !== "string" || !/^[a-z0-9-]+$/.test(slug)) {
    return res.status(400).json({ message: "Provide a product name and a lowercase slug using letters, numbers, and hyphens" });
  }
  if (!Number.isSafeInteger(price) || price < 0 || !Number.isInteger(durationDays) || durationDays < 1 || !Number.isInteger(maxDevices) || maxDevices < 1 || typeof currency !== "string" || !/^[A-Z]{3}$/.test(currency)) {
    return res.status(400).json({ message: "Price must be a non-negative integer in minor currency units; duration and PC limit must be positive integers" });
  }

  try {
    const app = await prisma.app.create({
      data: { name: name.trim(), slug, price, currency, durationDays, maxDevices },
    });
    return res.status(201).json({ app });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return res.status(409).json({ message: "That product slug already exists" });
    }
    return res.status(500).json({ message: "Unable to create product" });
  }
};

export const createPurchase = async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const appId = Number(req.body.appId);
  const keyId = req.body.keyId === undefined ? undefined : Number(req.body.keyId);
  if (!Number.isInteger(appId) || (keyId !== undefined && !Number.isInteger(keyId))) {
    return res.status(400).json({ message: "A valid product ID is required" });
  }

  try {
    const app = await prisma.app.findFirst({ where: { id: appId, active: true } });
    if (!app) return res.status(404).json({ message: "Product not found" });

    if (keyId !== undefined) {
      const key = await prisma.key.findFirst({ where: { id: keyId, userId, appId, revoked: false } });
      if (!key) return res.status(404).json({ message: "License not found for renewal" });
    }

    const sale = await prisma.sale.create({
      data: {
        reference: `SALE-${randomBytes(12).toString("hex").toUpperCase()}`,
        userId,
        appId,
        keyId,
        amount: app.price,
        currency: app.currency,
      },
      select: { id: true, reference: true, amount: true, currency: true, status: true },
    });
    return res.status(201).json({ sale, message: "Purchase request created. A license is issued only after payment is confirmed." });
  } catch {
    return res.status(500).json({ message: "Unable to start purchase" });
  }
};

export const listPendingSales = async (_req: AuthenticatedRequest, res: Response) => {
  try {
    const sales = await prisma.sale.findMany({
      where: { status: "PENDING" },
      include: {
        user: { select: { id: true, username: true, email: true } },
        app: { select: { id: true, name: true, currency: true } },
      },
      orderBy: { createdAt: "asc" },
    });
    return res.json({ sales });
  } catch {
    return res.status(500).json({ message: "Unable to load pending sales" });
  }
};

export const listMyLicenses = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const keys = await prisma.key.findMany({
      where: { userId: req.user!.id },
      include: {
        app: { select: { id: true, name: true, slug: true, maxDevices: true, durationDays: true } },
        activations: { select: { id: true, deviceId: true } },
      },
      orderBy: { updatedAt: "desc" },
    });
    return res.json({ licenses: keys.map((key) => ({ ...key, status: licenseStatus(key) })) });
  } catch {
    return res.status(500).json({ message: "Unable to load your licenses" });
  }
};

export const confirmSale = async (req: AuthenticatedRequest, res: Response) => {
  const saleId = Number(req.params.saleId);
  if (!Number.isInteger(saleId)) return res.status(400).json({ message: "Invalid sale ID" });

  let issued: { key: string; expiresAt: Date; appName: string; email: string; username: string } | null = null;
  try {
    const completed = await prisma.$transaction(async (tx) => {
      const sale = await tx.sale.findUnique({
        where: { id: saleId },
        include: { app: true, user: true, key: true },
      });
      if (!sale) throw new Error("SALE_NOT_FOUND");
      if (sale.status === "PAID" && sale.key) {
        return { sale, key: sale.key };
      }

      const paid = await tx.sale.update({ where: { id: saleId }, data: { status: "PAID" } });
      let keyRecord;
      if (sale.keyId) {
        const existing = await tx.key.findUnique({ where: { id: sale.keyId } });
        if (!existing || existing.userId !== sale.userId || existing.appId !== sale.appId || existing.revoked) {
          throw new Error("INVALID_RENEWAL_KEY");
        }
        const baseDate = existing.expiresAt > new Date() ? existing.expiresAt : new Date();
        const expiresAt = new Date(baseDate.getTime() + sale.app.durationDays * 24 * 60 * 60 * 1000);
        keyRecord = await tx.key.update({ where: { id: existing.id }, data: { expiresAt } });
      } else {
        const expiresAt = new Date(Date.now() + sale.app.durationDays * 24 * 60 * 60 * 1000);
        keyRecord = await tx.key.create({
          data: { key: createLicenseKey(), userId: sale.userId, appId: sale.appId, expiresAt },
        });
      }
      if (paid.keyId !== keyRecord.id) {
        await tx.sale.update({ where: { id: saleId }, data: { keyId: keyRecord.id } });
      }
      return { sale: paid, key: keyRecord };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    const saleUser = await prisma.user.findUnique({ where: { id: completed.sale.userId }, select: { email: true, username: true } });
    const saleApp = await prisma.app.findUnique({ where: { id: completed.sale.appId }, select: { name: true } });
    if (!saleUser || !saleApp) return res.status(500).json({ message: "Purchase completed but customer details could not be loaded" });

    issued = { key: completed.key.key, expiresAt: completed.key.expiresAt, appName: saleApp.name, email: saleUser.email, username: saleUser.username };
    try {
      await sendMail({
        to: issued.email,
        subject: `Your ${issued.appName} license key`,
        html: generateEmailLayout({
          title: "Your license is ready",
          bodyContent: `<p>Hello ${escapeHtml(issued.username)},</p><p>Your payment is confirmed. Your license for <strong>${escapeHtml(issued.appName)}</strong> is ready.</p><p style="font-size:20px;font-weight:bold;letter-spacing:2px">${issued.key}</p><p>Valid until ${issued.expiresAt.toLocaleDateString()}.</p><p>You can also view your key in your customer account.</p>`,
        }),
      });
    } catch (emailError) {
      console.error("License email delivery failed:", emailError);
      return res.status(200).json({ sale: completed.sale, license: { key: completed.key.key, expiresAt: completed.key.expiresAt }, warning: "Payment was recorded, but the license email could not be sent. The customer can still view it in their account." });
    }
    return res.json({ sale: completed.sale, license: { key: completed.key.key, expiresAt: completed.key.expiresAt } });
  } catch (error) {
    if (error instanceof Error && error.message === "SALE_NOT_FOUND") return res.status(404).json({ message: "Sale not found" });
    if (error instanceof Error && error.message === "INVALID_RENEWAL_KEY") return res.status(409).json({ message: "The license cannot be renewed" });
    console.error("Sale confirmation failed:", error);
    return res.status(500).json({ message: "Unable to confirm payment and issue license" });
  }
};

export const activateLicense = async (req: Request, res: Response) => {
  const { key: licenseKey, appName, appSlug, deviceId } = req.body || {};
  if (
    typeof licenseKey !== "string" || !licenseKey.trim() ||
    typeof appName !== "string" || !appName.trim() ||
    typeof appSlug !== "string" || !appSlug.trim() ||
    typeof deviceId !== "string" || !deviceId.trim() || deviceId.length > 200
  ) {
    return res.status(400).json({ message: "License key, app name, app slug, and a stable device ID are required" });
  }
  try {
    const normalizedDeviceId = deviceId.trim();
    const result = await prisma.$transaction(async (tx) => {
      const key = await tx.key.findUnique({ where: { key: licenseKey }, include: { app: true, activations: true } });
      if (!key) return { error: "INVALID" as const };
      const normalizeAppName = (value: string) => value.trim().replace(/\s+/g, " ").toLowerCase();
      if (key.app.slug !== appSlug.trim() || normalizeAppName(key.app.name) !== normalizeAppName(appName)) {
        return { error: "APP_MISMATCH" as const };
      }
      if (key.revoked) return { error: "REVOKED" as const };
      if (key.expiresAt <= new Date()) return { error: "EXPIRED" as const, expiresAt: key.expiresAt };

      const existing = key.activations.find((activation) => activation.deviceId === normalizedDeviceId);
      if (!existing && key.activations.length >= key.app.maxDevices) {
        return { error: "DEVICE_LIMIT_REACHED" as const, maxDevices: key.app.maxDevices, activeDevices: key.activations.length };
      }
      if (!existing) await tx.activation.create({ data: { keyId: key.id, deviceId: normalizedDeviceId } });
      return { app: key.app.name, appName: key.app.name, appSlug: key.app.slug, expiresAt: key.expiresAt, maxDevices: key.app.maxDevices };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    if ("error" in result) {
      if (result.error === "INVALID") return res.status(404).json({ valid: false, status: result.error, message: "License key not found" });
      if (result.error === "APP_MISMATCH") return res.status(403).json({ valid: false, status: result.error, message: "This license key is not valid for this app name and slug" });
      if (result.error === "EXPIRED") return res.status(403).json({ valid: false, status: result.error, expiresAt: result.expiresAt, message: "This license has expired" });
      if (result.error === "REVOKED") return res.status(403).json({ valid: false, status: result.error, message: "This license has been revoked" });
      return res.status(409).json({ valid: false, status: result.error, maxDevices: result.maxDevices, activeDevices: result.activeDevices, message: "This license is already used on the maximum number of PCs" });
    }
    return res.json({ valid: true, status: "ACTIVE", ...result });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && ["P2002", "P2034"].includes(error.code)) {
      return res.status(409).json({ valid: false, status: "RETRY", message: "Another activation was processed at the same time. Retry license verification." });
    }
    console.error("License activation failed:", error);
    return res.status(500).json({ message: "Unable to verify license" });
  }
};

export const validateLicense = async (req: Request, res: Response) => {
  const licenseKey = req.body?.key;
  const appSlug = req.body?.appSlug;
  const deviceId = req.body?.deviceId;
  if (typeof licenseKey !== "string" || !licenseKey.trim()) {
    return res.status(400).json({ valid: false, message: "A license key is required" });
  }
  if (typeof appSlug !== "string" || !appSlug.trim() || typeof deviceId !== "string" || !deviceId.trim() || deviceId.length > 200) {
    return res.status(400).json({ valid: false, message: "App slug and a stable device ID are required" });
  }

  try {
    const key = await prisma.key.findUnique({
      where: { key: licenseKey.trim() },
      include: {
        app: { select: { name: true, slug: true, maxDevices: true } },
        activations: { select: { deviceId: true } },
      },
    });
    if (!key) return res.status(404).json({ valid: false, status: "INVALID", message: "License key not found" });
    if (key.app.slug !== appSlug.trim()) {
      return res.status(403).json({ valid: false, status: "APP_MISMATCH", message: "This license key is not valid for this app" });
    }
    if (key.revoked) return res.status(403).json({ valid: false, status: "REVOKED", message: "This license has been revoked" });
    if (key.expiresAt <= new Date()) {
      return res.status(403).json({ valid: false, status: "EXPIRED", expiresAt: key.expiresAt, message: "This license has expired" });
    }
    const normalizedDeviceId = deviceId.trim();
    const deviceAlreadyActivated = key.activations.some((activation) => activation.deviceId === normalizedDeviceId);
    const activeDevices = key.activations.length;
    if (!deviceAlreadyActivated && activeDevices >= key.app.maxDevices) {
      return res.status(409).json({
        valid: false,
        status: "DEVICE_LIMIT_REACHED",
        expiresAt: key.expiresAt,
        maxDevices: key.app.maxDevices,
        activeDevices,
        message: "This license has reached its maximum number of devices",
      });
    }
    return res.json({
      valid: true,
      status: "ACTIVE",
      appName: key.app.name,
      appSlug: key.app.slug,
      expiresAt: key.expiresAt,
      maxDevices: key.app.maxDevices,
      activeDevices,
      deviceAlreadyActivated,
      activationAllowed: true,
    });
  } catch (error) {
    console.error("License validation failed:", error);
    return res.status(500).json({ valid: false, message: "Unable to verify license" });
  }
};

export const deactivateDevice = async (req: AuthenticatedRequest, res: Response) => {
  const activationId = Number(req.params.activationId);
  try {
    const activation = await prisma.activation.findUnique({ where: { id: activationId }, include: { key: true } });
    if (!activation || activation.key.userId !== req.user!.id) return res.status(404).json({ message: "Device activation not found" });
    await prisma.activation.delete({ where: { id: activationId } });
    return res.json({ message: "PC deactivated" });
  } catch {
    return res.status(500).json({ message: "Unable to deactivate PC" });
  }
};
