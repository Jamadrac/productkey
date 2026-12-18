import { Router } from "express";
import { requireAdmin, requireAuth } from "../middleware/auth";
import * as licenses from "./controller";

const licenseRouter = Router();

licenseRouter.get("/apps", licenses.listApps);
licenseRouter.post("/apps", requireAuth, requireAdmin, licenses.createApp);
licenseRouter.get("/mine", requireAuth, licenses.listMyLicenses);
licenseRouter.post("/validate", licenses.validateLicense);
licenseRouter.post("/activate", licenses.activateLicense);
licenseRouter.delete("/activations/:activationId", requireAuth, licenses.deactivateDevice);

export default licenseRouter;
