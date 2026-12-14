export async function sendPasswordResetEmail(email: string, resetUrl: string) {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!apiKey || !from) throw new Error("密码找回邮件服务尚未配置（RESEND_API_KEY、EMAIL_FROM）");

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from,
      to: [email],
      subject: "重置你的雕刻时光账号密码",
      html: `<div style="font-family:Arial,sans-serif;line-height:1.8;color:#29343d"><h2>重置账号密码</h2><p>我们收到了重置雕刻时光账号密码的请求。请点击下方链接设置新密码：</p><p><a href="${resetUrl}" style="display:inline-block;padding:10px 18px;background:#536f87;color:#fff;text-decoration:none;border-radius:6px">重置密码</a></p><p>此链接将在 30 分钟后失效，且只能使用一次。如果你没有提出此请求，可以忽略这封邮件。</p><p style="color:#89939c;font-size:12px">为保障账号安全，请勿将此链接转发给他人。</p></div>`,
    }),
  });
  if (!response.ok) {
    const detail = await response.text();
    console.error("Password reset email delivery failed", response.status, detail);
    throw new Error("重置邮件发送失败，请稍后重试");
  }
}
