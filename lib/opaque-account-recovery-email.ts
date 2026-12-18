import nodemailer from "nodemailer";

export async function sendOpaqueAccountRecoveryEmail(email: string, confirmationUrl: string) {
  const host = process.env.SMTP_HOST;
  const port = Number(process.env.SMTP_PORT ?? "465");
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  const from = process.env.SMTP_FROM || user;
  const secure = (process.env.SMTP_SECURE ?? (port === 465 ? "true" : "false")).toLowerCase() === "true";

  if (!host || !Number.isInteger(port) || port <= 0 || port > 65535 || !user || !pass || !from) {
    throw new Error("OPAQUE recovery email service is not fully configured");
  }

  const transporter = nodemailer.createTransport({
    host, port, secure, auth: { user, pass },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });

  try {
    const result = await transporter.sendMail({
      from,
      to: email,
      subject: "确认你的雕刻时光账号恢复请求",
      text: `我们收到了雕刻时光账号恢复请求。请打开以下链接确认本次请求：\n\n${confirmationUrl}\n\n此链接将在 30 分钟后失效且只能使用一次。确认邮箱后仍需输入你此前保存的一次性恢复码；仅凭此邮件链接不能更改账号凭据。如果你没有提出此请求，请忽略此邮件。\n`,
      html: `<div style="font-family:Arial,sans-serif;line-height:1.8;color:#29343d"><h2>确认账号恢复请求</h2><p>我们收到了雕刻时光账号恢复请求。请点击下方链接确认本次请求：</p><p><a href="${confirmationUrl}" style="display:inline-block;padding:10px 18px;background:#536f87;color:#fff;text-decoration:none;border-radius:6px">确认恢复请求</a></p><p>此链接将在 30 分钟后失效且只能使用一次。确认邮箱后仍需输入此前保存的一次性恢复码；仅凭此邮件链接不能更改账号凭据。</p><p style="color:#89939c;font-size:12px">如果你没有提出此请求，请忽略此邮件。</p></div>`,
    });
    if (!result.accepted.some((recipient) => recipient.toLowerCase() === email.toLowerCase())) {
      throw new Error("OPAQUE recovery email was not accepted by the SMTP relay");
    }
  } finally {
    transporter.close();
  }
}
