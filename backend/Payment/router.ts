import { Router } from "express";
import { requireAuth } from "../middleware/auth";
import { confirmLicensePayment, initiateLicensePayment, initiateRenewalPayment } from "./controller";

const paymentRouter = Router();

paymentRouter.post("/lenco/initiate-license-payment", requireAuth, initiateLicensePayment);
paymentRouter.post("/lenco/renew-license-payment", requireAuth, initiateRenewalPayment);
paymentRouter.post("/lenco/confirm-license-payment", requireAuth, confirmLicensePayment);

export default paymentRouter;
