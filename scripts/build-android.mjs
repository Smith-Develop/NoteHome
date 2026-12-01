// Genera la configuración de Bubblewrap (Trusted Web Activity) para publicar
// el panel en Google Play Store.
//
// Uso:
//   DOMINIO=https://tu-app.com node scripts/build-android.mjs
//
// Requisitos previos: tener la PWA publicada en HTTPS en ese dominio.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.join(__dirname, '..')

const host = (process.env.DOMINIO || 'https://TU-DOMINIO.com').replace(/\/+$/, '')
const packageId = process.env.PACKAGE_ID || 'com.panelhogar.app'
const appVersionName = process.env.APP_VERSION || '1.0.0'
const appVersionCode = Number(process.env.APP_VERSION_CODE || 1)

const twaManifest = {
  packageId,
  host,
  name: 'Panel Hogar',
  launcherName: 'Panel Hogar',
  display: 'standalone',
  themeColor: '#0F172A',
  themeColorDark: '#0F172A',
  navigationColor: '#F8FAFC',
  navigationColorDark: '#0F172A',
  backgroundColor: '#F8FAFC',
  enableNotifications: true,
  startUrl: '/',
  iconUrl: `${host}/icons/icon-512.png`,
  maskableIconUrl: `${host}/icons/maskable-512.png`,
  monochromeIconUrl: `${host}/icons/icon-192.png`,
  splashScreenFadeOutDuration: 300,
  appVersionName,
  appVersionCode,
  webManifestUrl: `${host}/manifest.webmanifest`,
  fallbackType: 'customtabs',
  features: {},
  shortcuts: [],
  generatorApp: 'bubblewrap-cli',
}

const dir = path.join(root, 'bubblewrap')
fs.mkdirSync(dir, { recursive: true })
const out = path.join(dir, 'twa-manifest.json')
fs.writeFileSync(out, JSON.stringify(twaManifest, null, 2))

console.log(`\n✔ Configuración generada en bubblewrap/twa-manifest.json`)
console.log(`   Dominio : ${host}`)
console.log(`   Package : ${packageId}`)
console.log(`   Push    : habilitado (enableNotifications: true)\n`)
console.log('Siguientes pasos:')
console.log('  1. Publica la PWA en HTTPS en ese dominio (ver README).')
console.log('  2. Instala Bubblewrap:  npm install -g @bubblewrap/cli')
console.log(`  3. Genera el proyecto Android:`)
console.log(`       bubblewrap init --manifest ${host}/manifest.webmanifest`)
console.log('  4. Compila el APK/AAB:')
console.log('       bubblewrap build')
console.log('  5. Sube el AAB a Google Play Console.')
