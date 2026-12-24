import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { normalizeBasePath } from './src/lib/base-path'

const repositoryName = process.env.GITHUB_REPOSITORY?.split('/')[1]
const base = normalizeBasePath(process.env.BASE_PATH || (repositoryName ? `/${repositoryName}/` : '/'))
const siteUrlOption = process.env.SITE_URL || (repositoryName
  ? `https://${process.env.GITHUB_REPOSITORY?.split('/')[0]}.github.io/${repositoryName}/`
  : 'http://localhost:5173/')
const siteUrl = siteUrlOption.endsWith('/') ? siteUrlOption : `${siteUrlOption}/`

export default defineConfig({
  base,
  plugins: [
    react(),
    {
      name: 'focal-social-metadata',
      transformIndexHtml: {
        order: 'post',
        handler(html) {
          return html.replace('</head>', `    <meta property="og:type" content="website" />\n    <meta property="og:locale" content="fr_FR" />\n    <meta property="og:site_name" content="FOCAL / Mika Juge" />\n    <meta property="og:title" content="FOCAL / Mika Juge — Photographies & vidéos" />\n    <meta property="og:description" content="Une collection cinématographique de photographies et de vidéos par Mika Juge." />\n    <meta property="og:url" content="${siteUrl}" />\n    <meta property="og:image" content="${new URL('generated/og-image.jpg', siteUrl).href}" />\n    <meta name="twitter:card" content="summary_large_image" />\n  </head>`)
        },
      },
    },
  ],
  build: {
    target: 'es2022',
    sourcemap: false,
  },
})
