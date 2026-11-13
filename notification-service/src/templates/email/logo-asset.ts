/**
 * Logo "fw" do FinWise para os e-mails: o mesmo desenho de `finwise-hub/public/favicon.svg`
 * (portal, verde-petroleo), renderizado em PNG 144x144 com fundo transparente. Exibido a
 * 36px, fica nitido em telas 4x.
 *
 * Vai embutido no e-mail (anexo inline, `cid:`) em vez de apontar para uma URL: assim
 * aparece sem depender de hospedagem, de APP_PUBLIC_URL ou de rede, e nao ha pixel de
 * rastreio externo. Se a marca mudar, regenere o PNG a partir do favicon.svg.
 */
export const LOGO_CID = 'finwise-logo';

export const LOGO_PNG = Buffer.from(
  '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' +
  'SURBVAMAuU2abo/+WiIAAAAASUVORK5CYII=',
  'base64',
);
