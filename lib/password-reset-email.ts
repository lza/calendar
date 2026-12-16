import nodemailer from "nodemailer";

export async function sendPasswordResetEmail(email: string, resetUrl: string) {
  const host = process.env.SMTP_HOST;
  const port = Number(process.env.SMTP_PORT ?? "465");
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  const from = process.env.SMTP_FROM || user;
  const secure = (process.env.SMTP_SECURE ?? (port === 465 ? "true" : "false")).toLowerCase() === "true";

  if (!host || !Number.isInteger(port) || port <= 0 || port > 65535 || !user || !pass || !from) {
    throw new Error("密码找回邮件服务尚未配置完整，请检查 SMTP_HOST、SMTP_PORT、SMTP_USER、SMTP_PASS 和 SMTP_FROM");
  }

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure,
    auth: { user, pass },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });

  try {
    const result = await transporter.sendMail({
    from,
    to: email,
    subject: "重置你的雕刻时光账号密码",
    text: `我们收到了重置雕刻时光账号密码的请求。请打开以下链接设置新密码：\n\n${resetUrl}\n\n此链接将在 30 分钟后失效，且只能使用一次。如果你没有提出此请求，可以忽略这封邮件。`,
    html: `<div style="font-family:Arial,sans-serif;line-height:1.8;color:#29343d"><h2>重置账号密码</h2><p>我们收到了重置雕刻时光账号密码的请求。请点击下方链接设置新密码：</p><p><a href="${resetUrl}" style="display:inline-block;padding:10px 18px;background:#536f87;color:#fff;text-decoration:none;border-radius:6px">重置密码</a></p><p>此链接将在 30 分钟后失效，且只能使用一次。如果你没有提出此请求，可以忽略这封邮件。</p><p style="color:#89939c;font-size:12px">为保障账号安全，请勿将此链接转发给他人。</p></div>`,
    });

    // Nodemailer may resolve with all recipients rejected. Treat that as a
    // delivery failure rather than resetting the breaker as a success.
    if (!result.accepted.some((recipient) => {
      const address = typeof recipient === "string" ? recipient : recipient.address;
      return address.toLowerCase() === email.toLowerCase();
    })) {
      throw new Error("Password reset email was not accepted by the SMTP relay");
    }
  } finally {
    transporter.close();
  }
}
