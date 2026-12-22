/**
 * Política de contenido en modo SOLO REPORTE: el navegador no bloquea nada, avisa a /api/csp-report (queda en
 * los registros de Vercel) lo que habría bloqueado. Cuando pasen unos días sin avisos legítimos se cambia la
 * cabecera a `Content-Security-Policy`. Next inyecta scripts en línea para hidratar, por eso 'unsafe-inline'
 * en script-src hasta pasar a nonces; lo demás ya está cerrado a 'self'. No hay scripts de terceros.
 */
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "media-src 'self' blob: data:",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  'report-uri /api/csp-report',
].join('; ')

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // No anunciar el framework ni su versión.
  poweredByHeader: false,

  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          // Evita que el navegador adivine el tipo de contenido.
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          // El panel no debe poder embeberse en un iframe ajeno (clickjacking).
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Content-Security-Policy-Report-Only', value: CSP },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=(), payment=()',
          },
          // Fuerza HTTPS una vez que el sitio está publicado.
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=31536000; includeSubDomains',
          },
        ],
      },
    ]
  },
}

module.exports = nextConfig
