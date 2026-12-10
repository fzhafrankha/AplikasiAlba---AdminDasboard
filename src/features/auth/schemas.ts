import { z } from "zod";

import { publicConfig } from "@/config/public";

export const loginSchema = z.object({
  identifier: z.string().trim().min(1, "Wajib diisi"),
  password: z.string().min(1, "Wajib diisi"),
});
export type LoginValues = z.infer<typeof loginSchema>;

export const mfaCodeSchema = z.object({
  code: z
    .string()
    .regex(new RegExp(`^\\d{${publicConfig.totpCodeLength}}$`), `Kode harus ${publicConfig.totpCodeLength} digit angka`),
});
export type MfaCodeValues = z.infer<typeof mfaCodeSchema>;

export const forgotSchema = z.object({
  email: z.string().trim().pipe(z.email("Email tidak valid")),
});
export type ForgotValues = z.infer<typeof forgotSchema>;

export const resetSchema = z.object({
  code: z
    .string()
    .regex(new RegExp(`^\\d{${publicConfig.otpCodeLength}}$`), `Kode harus ${publicConfig.otpCodeLength} digit angka`),
  new_password: z
    .string()
    .min(publicConfig.passwordMinLength, `Minimal ${publicConfig.passwordMinLength} karakter`)
    .max(publicConfig.passwordMaxLength, `Maksimal ${publicConfig.passwordMaxLength} karakter`),
});
export type ResetValues = z.infer<typeof resetSchema>;

export const loginResultSchema = z.object({
  data: z.object({
    mfa_required: z.boolean(),
    mfa_setup_required: z.boolean(),
    mfa_email_available: z.boolean().default(false),
  }),
});

export const totpSetupResultSchema = z.object({
  data: z.object({ secret: z.string().min(1), otpauth_url: z.string().min(1) }),
});

export const mfaEmailSentSchema = z.object({ data: z.object({ sent_to: z.string() }) });
