import { z } from "zod";

const emailSchema = z.string().trim().toLowerCase().pipe(z.email("请输入有效的邮箱地址")).refine((value) => value.length <= 254, "邮箱地址不能超过254个字符");
const nicknameSchema = z.string().trim().min(1, "请输入昵称").max(40, "昵称不能超过40个字符");
const avatarUrlSchema = z.union([
  z.literal(""),
  z.url("头像地址必须是有效的 URL").refine((value) => ["http:", "https:"].includes(new URL(value).protocol), "头像地址仅支持 HTTP 或 HTTPS"),
]).transform((value) => value || null);

export const passwordSchema = z.string().min(10, "密码至少需要10个字符").max(128, "密码不能超过128个字符")
  .refine((value) => /[a-z]/.test(value) && /[A-Z]/.test(value) && /\d/.test(value), "密码需同时包含大小写字母和数字");

export const registerSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  nickname: nicknameSchema,
  avatarUrl: avatarUrlSchema.optional().default(null),
}).strict();

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(128),
}).strict();

export const profilePatchSchema = z.object({
  nickname: nicknameSchema,
  avatarUrl: avatarUrlSchema,
}).strict();

export const passwordChangeSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: passwordSchema,
}).strict();

export const authUserSchema = z.object({
  id: z.string().uuid(),
  email: z.email(),
  nickname: z.string().min(1).max(40),
  avatarUrl: z.url().nullable(),
  role: z.enum(["USER", "ADMIN"]),
});
export type AuthUser = z.infer<typeof authUserSchema>;
export const authResponseSchema = z.object({ user: authUserSchema }).strict();
