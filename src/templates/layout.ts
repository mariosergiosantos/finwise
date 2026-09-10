const BRAND_COLOR = '#0F62FE';

export function renderLayout(title: string, bodyHtml: string): string {
  return `<!doctype html>
<html lang="pt-BR">
  <body style="margin:0;padding:0;background-color:#f4f5f7;font-family:Arial,Helvetica,sans-serif;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:24px 0;">
      <tr>
        <td align="center">
          <table role="presentation" width="480" cellpadding="0" cellspacing="0" style="background-color:#ffffff;border-radius:8px;overflow:hidden;">
            <tr>
              <td style="background-color:${BRAND_COLOR};padding:20px 24px;">
                <span style="color:#ffffff;font-size:20px;font-weight:bold;">FinWise</span>
              </td>
            </tr>
            <tr>
              <td style="padding:24px;color:#1a1a1a;font-size:15px;line-height:1.5;">
                <h1 style="font-size:18px;margin:0 0 16px;">${title}</h1>
                ${bodyHtml}
              </td>
            </tr>
            <tr>
              <td style="padding:16px 24px;background-color:#f4f5f7;color:#6b7280;font-size:12px;">
                FinWise &middot; este e-mail foi enviado automaticamente, nao responda.
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}
