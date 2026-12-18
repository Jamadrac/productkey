import { randomInt } from "crypto";

const generateRandomDigit = (): number => randomInt(0, 10);

export const generateOTP = (): string => {
  const otp = Array.from({ length: 6 }, generateRandomDigit).join('');
  return otp;
};
