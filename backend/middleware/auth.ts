import { NextFunction, Request, Response } from "express";
import jwt, { JwtPayload } from "jsonwebtoken";

export interface AuthenticatedRequest extends Request {
  user?: { id: number; role: string };
}

export const requireAuth = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  const authorization = req.headers.authorization;
  const token = authorization?.startsWith("Bearer ") ? authorization.slice(7) : undefined;
  const secret = process.env.JWT_SECRET;

  if (!token || !secret) {
    return res.status(401).json({ message: "Authentication required" });
  }

  try {
    const payload = jwt.verify(token, secret) as JwtPayload;
    if (typeof payload.userId !== "number" || typeof payload.role !== "string") {
      return res.status(401).json({ message: "Invalid authentication token" });
    }
    req.user = { id: payload.userId, role: payload.role.trim().toUpperCase() };
    return next();
  } catch {
    return res.status(401).json({ message: "Invalid or expired authentication token" });
  }
};

export const requireAdmin = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  if (!req.user || !["ADMIN", "SUPERUSER"].includes(req.user.role.trim().toUpperCase())) {
    return res.status(403).json({ message: "Administrator access required" });
  }
  return next();
};
