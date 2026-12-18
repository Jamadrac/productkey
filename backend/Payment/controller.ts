import { Response } from "express";
import { prisma } from "../config/db";
import { AuthenticatedRequest } from "../middleware/auth";
import { generateEmailLayout } from "../utils/emailTemplate";
import { sendMail } from "../utils/mail";
import { createLencoReference, fulfillPaidSale, getLencoCheckoutConfig, verifyLencoPayment } from "./lenco";

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (character) => {
  const entities: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  return entities[character] ?? character;
});

const startLicensePayment = async (req: AuthenticatedRequest, res: Response, appId: number, keyId?: number) => {
  const { publicKey, currency } = getLencoCheckoutConfig();
  if (!publicKey) return res.status(500).json({ success: false, message: "Lenco public key is not configured." });

  try {
    const [user, app] = await Promise.all([
      prisma.user.findUnique({ where: { id: req.user!.id }, select: { id: true, username: true, firstName: true, lastName: true, email: true, phoneNumber: true } }),
      prisma.app.findFirst({ where: { id: appId, active: true } }),
    ]);
    if (!user) return res.status(404).json({ success: false, message: "User not found." });
    if (!app) return res.status(404).json({ success: false, message: "Product not found." });
    if (!Number.isSafeInteger(app.price) || app.price <= 0) return res.status(400).json({ success: false, message: "This product has an invalid price." });
    if (currency.toUpperCase() !== app.currency.toUpperCase()) {
      return res.status(400).json({ success: false, message: "The product currency does not match the configured Lenco currency." });
    }

    if (keyId !== undefined) {
      const key = await prisma.key.findFirst({ where: { id: keyId, userId: user.id, appId, revoked: false } });
      if (!key) return res.status(404).json({ success: false, message: "License not found for renewal." });
    }

    // Product prices are stored in the smallest currency unit; Lenco expects major units.
    const amount = app.price / 100;
    if (!Number.isFinite(amount) || amount <= 0) return res.status(400).json({ success: false, message: "This product has an invalid payment amount." });
    const reference = createLencoReference();
    const sale = await prisma.sale.create({
      data: { reference, userId: user.id, appId, keyId, amount: app.price, currency: app.currency, status: "PENDING" },
    });

    return res.status(201).json({
      success: true,
      data: {
        key: publicKey,
        email: user.email,
        reference: sale.reference,
        amount,
        currency,
        channels: ["card", "mobile-money"],
        customer: { firstName: user.firstName || user.username, lastName: user.lastName || "", phone: user.phoneNumber || undefined },
        label: `${app.name} license purchase`,
        bearer: "merchant",
      },
    });
  } catch (error) {
    console.error("License payment initialization failed:", error);
    return res.status(500).json({ success: false, message: "Could not initialize payment." });
  }
};

export const initiateLicensePayment = async (req: AuthenticatedRequest, res: Response) => {
  const appId = Number(req.body?.appId);
  const keyId = req.body?.keyId === undefined ? undefined : Number(req.body.keyId);
  if (!Number.isInteger(appId) || appId <= 0 || (keyId !== undefined && (!Number.isInteger(keyId) || keyId <= 0))) {
    return res.status(400).json({ success: false, message: "A valid product ID is required." });
  }
  return startLicensePayment(req, res, appId, keyId);
};

export const initiateRenewalPayment = async (req: AuthenticatedRequest, res: Response) => {
  const keyId = Number(req.body?.keyId);
  if (!Number.isInteger(keyId) || keyId <= 0) {
    return res.status(400).json({ success: false, message: "A valid license ID is required." });
  }

  try {
    const key = await prisma.key.findFirst({
      where: { id: keyId, userId: req.user!.id, revoked: false },
      select: { appId: true },
    });
    if (!key) return res.status(404).json({ success: false, message: "License not found for renewal." });
    return startLicensePayment(req, res, key.appId, keyId);
  } catch (error) {
    console.error("License renewal initialization failed:", error);
    return res.status(500).json({ success: false, message: "Could not initialize renewal payment." });
  }
};

export const confirmLicensePayment = async (req: AuthenticatedRequest, res: Response) => {
  const reference = String(req.body?.reference || "");
  if (!reference || reference.length > 200) return res.status(400).json({ success: false, message: "Payment reference is required." });

  try {
    const sale = await prisma.sale.findFirst({
      where: { reference, userId: req.user!.id },
      include: { app: true, key: true },
    });
    if (!sale) return res.status(404).json({ success: false, message: "Purchase was not found." });
    if (sale.status === "PAID" && sale.key) return res.json({ success: true, message: "Payment already confirmed.", license: { expiresAt: sale.key.expiresAt } });

    const verified = await verifyLencoPayment(reference, sale.amount / 100, sale.currency);
    if (!verified) return res.status(402).json({ success: false, message: "Lenco has not confirmed this payment yet." });

    const finalized = await fulfillPaidSale(sale.id);
    const user = await prisma.user.findUnique({ where: { id: sale.userId }, select: { email: true, username: true } });
    if (!user) return res.status(500).json({ success: false, message: "Payment was recorded, but customer details could not be loaded." });

    let emailWarning: string | undefined;
    try {
      await sendMail({
        to: user.email,
        subject: `Your ${sale.app.name} license key`,
        html: generateEmailLayout({
          title: "Your license is ready",
          bodyContent: `<p>Hello ${escapeHtml(user.username)},</p><p>Your payment is confirmed. Your license for <strong>${escapeHtml(sale.app.name)}</strong> is ready.</p><p style="font-size:20px;font-weight:bold;letter-spacing:2px">${finalized.key.key}</p><p>Valid until ${finalized.key.expiresAt.toLocaleDateString()}.</p><p>You can also view your key in your customer account.</p>`,
        }),
      });
    } catch (emailError) {
      console.error("License email delivery failed:", emailError);
      emailWarning = "Payment was confirmed, but the license email could not be sent. Your key is available in your account.";
    }

    return res.json({
      success: true,
      message: "Payment confirmed and license issued.",
      ...(emailWarning ? { warning: emailWarning } : {}),
      license: { key: finalized.key.key, expiresAt: finalized.key.expiresAt },
    });
  } catch (error) {
    console.error("License payment confirmation failed:", error);
    return res.status(400).json({ success: false, message: error instanceof Error ? error.message : "Could not confirm payment." });
  }
};
