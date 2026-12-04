import { build } from 'esbuild'
import { execSync } from 'child_process'
import path from 'path'
import fs from 'fs'
import JavaScriptObfuscator from 'javascript-obfuscator'

const rootDir = process.cwd()

const excludeAdminWorkspacePlugin = {
  name: 'exclude-admin-workspace',
  setup(buildApi) {
    buildApi.onResolve({ filter: /(^|\/)components\/admin(\/|$)|LegacyAdminWorkspace/ }, (args) => {
      throw new Error(
        `[Security Guard] Admin module "${args.path}" is strictly forbidden in the public standalone/Android bundle (imported from ${args.importer}).`,
      )
    })
  },
}

async function buildStandalone() {
  console.log('[1/3] Bundling Yafa One public standalone application with esbuild...')

  const apiOrigin =
    process.env.NEXT_PUBLIC_SITE_URL ||
    process.env.FIGMA_PUBLIC_URL ||
    'https://ais-pre-wyfhgmprvy5tciy3ynscos-623825382652.europe-west1.run.app'

  const outJsPath = path.join(rootDir, 'public', 'app.js')
  const outMapPath = `${outJsPath}.map`
  if (fs.existsSync(outMapPath)) {
    fs.unlinkSync(outMapPath)
  }

  await build({
    entryPoints: [path.join(rootDir, 'src', 'standalone-entry.tsx')],
    bundle: true,
    outfile: outJsPath,
    format: 'esm',
    minify: true,
    sourcemap: false,
    legalComments: 'none',
    drop: ['debugger'],
    target: ['es2020', 'chrome80', 'edge80'],
    plugins: [excludeAdminWorkspacePlugin],
    define: {
      'process.env.NODE_ENV': '"production"',
      'process.env.NEXT_PUBLIC_PUBLIC_APP_ONLY': '"1"',
      'process.env.NEXT_PUBLIC_SITE_URL': JSON.stringify(apiOrigin),
    },
    loader: {
      '.png': 'dataurl',
      '.jpg': 'dataurl',
      '.svg': 'text',
    },
  })

  // Apply production JS obfuscation for standalone/Android WebView bundle without breaking WebView/Capacitor globals
  const bundledCode = fs.readFileSync(outJsPath, 'utf-8')
  const obfuscatedResult = JavaScriptObfuscator.obfuscate(bundledCode, {
    compact: true,
    controlFlowFlattening: false,
    deadCodeInjection: false,
    debugProtection: false,
    disableConsoleOutput: false,
    identifierNamesGenerator: 'hexadecimal',
    renameGlobals: false,
    selfDefending: false,
    simplify: true,
    splitStrings: false,
    stringArray: true,
    stringArrayEncoding: ['base64'],
    stringArrayThreshold: 0.65,
    unicodeEscapeSequence: false,
  })
  fs.writeFileSync(outJsPath, obfuscatedResult.getObfuscatedCode(), 'utf-8')
  console.log('✔ Generated & obfuscated public/app.js (public-only, no admin modules, no source maps)')

  console.log('[2/3] Compiling Tailwind CSS design system with @tailwindcss/cli...')
  execSync('npx @tailwindcss/cli -i "src/app/(frontend)/styles.css" -o "public/app.css"', {
    cwd: rootDir,
    stdio: 'inherit',
  })
  console.log('✔ Generated public/app.css')

  console.log('[3/3] Preparing public/index.html for native Android container...')
  const htmlContent = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover">
  <title>يافع ون | Yafa One</title>
  <link rel="stylesheet" href="app.css">
  <link rel="icon" href="icons/icon-512.png">
  <style>
    @keyframes yafa-spin {
      to { transform: rotate(360deg); }
    }
  </style>
</head>
<body class="min-h-screen bg-white text-zinc-950 antialiased" dir="rtl">
  <div id="root">
    <div style="min-height: 100vh; display: flex; flex-direction: column; align-items: center; justify-content: center; background: radial-gradient(circle at 50% 30%, #08614f 0%, #064b3d 60%, #032b23 100%); color: white; padding: 24px; text-align: center;">
      <div style="width: 120px; height: 120px; margin-bottom: 20px; border-radius: 26px; overflow: hidden; box-shadow: 0 10px 25px rgba(0,0,0,0.4); background: #064b3d; display: flex; align-items: center; justify-content: center;">
        <img src="assets/aistudio/file_0000000007288208a6004fdc6e9447ff_d4d60dcb.jpg" alt="يافع ون" style="width:100%;height:100%;object-fit:cover;" onerror="this.src='yafa-one-icon-source.jpg'">
      </div>
      <h1 style="font-size: 26px; font-weight: 800; color: #eedab0; margin: 0 0 6px;">يافع ون | Yafa One</h1>
      <p style="font-size: 14px; color: #b8ded3; margin: 0 0 24px; font-weight: 500;">سوق يافع التجاري الشامل</p>
      <div style="width: 36px; height: 36px; border: 3px solid rgba(255,255,255,0.2); border-top-color: #eedab0; border-radius: 50%; animation: yafa-spin 0.8s linear infinite;"></div>
    </div>
  </div>
  <script type="module" src="app.js"></script>
  <script>
    // Failsafe watchdog: If app.js takes longer than 4s, provide manual bypass
    setTimeout(function() {
      var root = document.getElementById('root');
      if (root && root.querySelector && root.querySelector('[style*="yafa-spin"]')) {
        var fallbackBox = document.createElement('div');
        fallbackBox.style.marginTop = '20px';
        fallbackBox.style.textAlign = 'center';
        fallbackBox.innerHTML = '<p style="color:#eedab0;font-size:13px;margin-bottom:12px;">استغرق بدء التطبيق وقتاً أطول من المعتاد</p>' +
          '<button onclick="window.location.hash=\\'#/visitor/home\\';window.location.reload();" style="background:#eedab0;color:#064b3d;border:none;padding:8px 18px;border-radius:8px;font-weight:bold;cursor:pointer;font-size:13px;">تخطي والبدء الآن</button>';
        var spinnerParent = root.querySelector('[style*="yafa-spin"]').parentNode;
        if (spinnerParent) spinnerParent.appendChild(fallbackBox);
      }
    }, 4000);
  </script>
</body>
</html>
`
  fs.writeFileSync(path.join(rootDir, 'public', 'index.html'), htmlContent, 'utf-8')
  console.log('✔ Updated public/index.html with native standalone app loader')
}

buildStandalone().catch((err) => {
  console.error('Error during standalone build:', err)
  process.exit(1)
})
