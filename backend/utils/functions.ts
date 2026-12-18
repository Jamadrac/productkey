import jwt from "jsonwebtoken";

export const generateToken = (user: any) => {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error("JWT_SECRET must be configured");
  return jwt.sign({ userId: user.id, role: user.role }, secret, { expiresIn: "12h" });
};
  