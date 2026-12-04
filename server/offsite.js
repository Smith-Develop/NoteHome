import crypto from 'node:crypto'

// Copia externa: sube archivos a un almacenamiento compatible con S3
// (Cloudflare R2, Backblaze B2, AWS S3, MinIO…). Se activa al definir las
// variables BACKUP_S3_*; sin ellas no hace nada.
// La firma es AWS Signature V4 hecha a mano para no añadir dependencias.

const config = () => {
  const endpoint = (process.env.BACKUP_S3_ENDPOINT || '').replace(/\/+$/, '')
  const bucket = process.env.BACKUP_S3_BUCKET || ''
  const accessKey = process.env.BACKUP_S3_ACCESS_KEY || ''
  const secretKey = process.env.BACKUP_S3_SECRET_KEY || ''
  if (!endpoint || !bucket || !accessKey || !secretKey) return null
  return {
    endpoint,
    bucket,
    accessKey,
    secretKey,
    region: process.env.BACKUP_S3_REGION || 'auto',
    prefix: (process.env.BACKUP_S3_PREFIX || 'notehome').replace(/^\/+|\/+$/g, ''),
  }
}

export const offsiteEnabled = () => Boolean(config())

// Último intento, para mostrarlo en el panel de superadmin.
export const offsiteStatus = { lastAt: null, lastName: null, ok: null, error: null }

const sha256 = (data) => crypto.createHash('sha256').update(data).digest('hex')
const hmac = (key, data) => crypto.createHmac('sha256', key).update(data).digest()
const encodePath = (p) => p.split('/').map((part) => encodeURIComponent(part)).join('/')

// Firma AWS Signature V4 de una petición. `headers` en minúsculas, con host.
export function signV4({ method, path, query = '', headers, payloadHash, accessKey, secretKey, region, amzDate }) {
  const dateStamp = amzDate.slice(0, 8)
  const names = Object.keys(headers).sort()
  const signedHeaders = names.join(';')
  const canonicalRequest = [
    method,
    path,
    query,
    names.map((h) => `${h}:${String(headers[h]).trim()}\n`).join(''),
    signedHeaders,
    payloadHash,
  ].join('\n')
  const scope = `${dateStamp}/${region}/s3/aws4_request`
  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256(canonicalRequest)].join('\n')
  let signingKey = hmac('AWS4' + secretKey, dateStamp)
  for (const part of [region, 's3', 'aws4_request']) signingKey = hmac(signingKey, part)
  const signature = crypto.createHmac('sha256', signingKey).update(stringToSign).digest('hex')
  return `AWS4-HMAC-SHA256 Credential=${accessKey}/${scope},SignedHeaders=${signedHeaders},Signature=${signature}`
}

export async function uploadOffsite(name, body, contentType = 'application/octet-stream') {
  const cfg = config()
  if (!cfg) return false
  const key = `${cfg.prefix ? cfg.prefix + '/' : ''}${name}`
  const url = new URL(`${cfg.endpoint}/${encodePath(cfg.bucket)}/${encodePath(key)}`)
  const amzDate = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
  const payloadHash = sha256(body)
  const headers = { host: url.host, 'content-type': contentType, 'x-amz-content-sha256': payloadHash, 'x-amz-date': amzDate }
  const authorization = signV4({ method: 'PUT', path: url.pathname, headers, payloadHash, amzDate, ...cfg })

  const res = await fetch(url, {
    method: 'PUT',
    // fetch pone él mismo la cabecera host (la misma que se ha firmado).
    headers: { 'content-type': contentType, 'x-amz-content-sha256': payloadHash, 'x-amz-date': amzDate, authorization },
    body,
    signal: AbortSignal.timeout(60_000),
  })
  if (!res.ok) {
    const text = (await res.text().catch(() => '')).slice(0, 300)
    throw new Error(`S3 respondió ${res.status}: ${text}`)
  }
  return true
}

// Sube y anota el resultado; nunca lanza (la copia local ya está hecha).
export async function sendOffsite(name, body, contentType) {
  if (!offsiteEnabled()) return false
  try {
    await uploadOffsite(name, body, contentType)
    Object.assign(offsiteStatus, { lastAt: new Date().toISOString(), lastName: name, ok: true, error: null })
    return true
  } catch (error) {
    Object.assign(offsiteStatus, { lastAt: new Date().toISOString(), lastName: name, ok: false, error: error.message })
    console.error(`[notehome] no se pudo subir ${name} a la copia externa`, error.message)
    return false
  }
}
