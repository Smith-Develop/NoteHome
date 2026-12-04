import crypto from 'node:crypto'
import { db, uid, nowIso } from './db.js'
import { getSetting, saveSetting } from './settings.js'
import { FREE_FEATURES, PLAN_FEATURES, planSettings, stripeEnabled } from './plans.js'
import { runOnce } from './shopping.js'
import { DEFAULT_FAQS, PAGES, SITE_DEFAULTS } from './site-content.js'

// Web pública (inicio, precios, preguntas frecuentes, sobre nosotros y
// legales) hecha en el servidor, para que buscadores y asistentes de IA la
// lean entera sin ejecutar JavaScript. Todo el texto editable vive en la base
// y se cambia desde /admin.

db.exec(`CREATE TABLE IF NOT EXISTS faqs (
  id TEXT PRIMARY KEY,
  category TEXT NOT NULL DEFAULT '',
  question TEXT NOT NULL,
  answer TEXT NOT NULL,
  position INTEGER NOT NULL DEFAULT 0,
  published INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL
)`)

export function runSiteMigrations() {
  runOnce('faqs-seed-v1', () => {
    const insert = db.prepare('INSERT INTO faqs (id, category, question, answer, position, published, updated_at) VALUES (?, ?, ?, ?, ?, 1, ?)')
    DEFAULT_FAQS.forEach((f, i) => insert.run(uid(), f.category, f.question, f.answer, i, nowIso()))
  })
}

/* ---------------- datos ---------------- */

export function siteSettings() {
  const s = getSetting('site', SITE_DEFAULTS)
  s.verification = { ...SITE_DEFAULTS.verification, ...(s.verification || {}) }
  s.sameAs = Array.isArray(s.sameAs) ? s.sameAs : []
  if (!s.indexNowKey) {
    s.indexNowKey = crypto.randomBytes(16).toString('hex')
    saveSetting('site', s)
  }
  return s
}

export function pageSeo(path) {
  const overrides = getSetting('seo_pages')[path] || {}
  return { ...PAGES[path], ...overrides, path }
}

const listFaqs = (all = false) =>
  db
    .prepare(`SELECT * FROM faqs ${all ? '' : 'WHERE published = 1'} ORDER BY position ASC, rowid ASC`)
    .all()
    .map((f) => ({ id: f.id, category: f.category, question: f.question, answer: f.answer, position: f.position, published: Boolean(f.published), updatedAt: f.updated_at }))

function lastModified(site) {
  const faq = db.prepare('SELECT MAX(updated_at) AS d FROM faqs').get()?.d || ''
  return [site.updatedAt, faq, site.launchedAt].filter(Boolean).sort().pop().slice(0, 10)
}

/* ---------------- utilidades ---------------- */

const esc = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
const jsonLd = (data) => `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`
// Párrafos a partir de texto con saltos de línea en blanco.
const paragraphs = (text) =>
  String(text || '')
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p>${esc(p)}</p>`)
    .join('')

export function siteBase(req, site = siteSettings()) {
  const configured = String(site.siteUrl || '').replace(/\/+$/, '')
  return configured || `${req.protocol}://${req.get('host')}`
}

function price(cents, currency) {
  return (cents / 100).toLocaleString('es-ES', { style: 'currency', currency: String(currency || 'eur').toUpperCase(), minimumFractionDigits: cents % 100 ? 2 : 0 })
}

const longDate = (iso) => new Date(iso + 'T12:00:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' })

/* ---------------- plantilla ---------------- */

const NAV = [
  ['/precios', 'Precios'],
  ['/preguntas-frecuentes', 'Preguntas frecuentes'],
  ['/sobre-nosotros', 'Sobre nosotros'],
]

function layout(req, { path, body, schema = [], breadcrumb = true }) {
  const site = siteSettings()
  const base = siteBase(req, site)
  const seo = pageSeo(path)
  const url = base + (path === '/' ? '/' : path)
  const image = /^https?:\/\//.test(site.ogImage) ? site.ogImage : base + (site.ogImage || '/icons/icon-512.png')
  const modified = lastModified(site)
  const v = site.verification
  const verification = [
    v.google && `<meta name="google-site-verification" content="${esc(v.google)}" />`,
    v.bing && `<meta name="msvalidate.01" content="${esc(v.bing)}" />`,
    v.yandex && `<meta name="yandex-verification" content="${esc(v.yandex)}" />`,
    v.baidu && `<meta name="baidu-site-verification" content="${esc(v.baidu)}" />`,
    v.pinterest && `<meta name="p:domain_verify" content="${esc(v.pinterest)}" />`,
    v.facebook && `<meta name="facebook-domain-verification" content="${esc(v.facebook)}" />`,
  ].filter(Boolean)

  const organization = {
    '@type': 'Organization',
    '@id': base + '/#organizacion',
    name: site.legalName || site.brand,
    url: base + '/',
    logo: base + '/icons/icon-512.png',
    ...(site.contactEmail ? { email: site.contactEmail, contactPoint: { '@type': 'ContactPoint', contactType: 'customer support', email: site.contactEmail, availableLanguage: ['es'] } } : {}),
    ...(site.ownerName ? { founder: { '@id': base + '/sobre-nosotros#autor' } } : {}),
    ...(site.sameAs.length ? { sameAs: site.sameAs } : {}),
  }
  const graph = [
    organization,
    { '@type': 'WebSite', '@id': base + '/#web', url: base + '/', name: site.brand, inLanguage: 'es', publisher: { '@id': base + '/#organizacion' } },
    {
      '@type': 'WebPage',
      '@id': url + '#pagina',
      url,
      name: seo.title,
      description: seo.description,
      inLanguage: 'es',
      isPartOf: { '@id': base + '/#web' },
      dateModified: modified,
      datePublished: site.launchedAt,
      ...(site.ownerName ? { author: { '@id': base + '/sobre-nosotros#autor' } } : {}),
      publisher: { '@id': base + '/#organizacion' },
    },
    ...(site.ownerName
      ? [{ '@type': 'Person', '@id': base + '/sobre-nosotros#autor', name: site.ownerName, jobTitle: site.ownerRole, ...(site.ownerUrl ? { url: site.ownerUrl, sameAs: [site.ownerUrl] } : {}), worksFor: { '@id': base + '/#organizacion' } }]
      : []),
    ...(breadcrumb && path !== '/'
      ? [{ '@type': 'BreadcrumbList', itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Inicio', item: base + '/' },
          { '@type': 'ListItem', position: 2, name: seo.name, item: url },
        ] }]
      : []),
    ...schema,
  ]

  return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${esc(seo.title)}</title>
<meta name="description" content="${esc(seo.description)}" />
<link rel="canonical" href="${esc(url)}" />
<meta name="robots" content="${seo.noindex ? 'noindex, follow' : 'index, follow, max-snippet:-1, max-image-preview:large'}" />
<meta property="og:type" content="website" />
<meta property="og:locale" content="es_ES" />
<meta property="og:site_name" content="${esc(site.brand)}" />
<meta property="og:title" content="${esc(seo.title)}" />
<meta property="og:description" content="${esc(seo.description)}" />
<meta property="og:url" content="${esc(url)}" />
<meta property="og:image" content="${esc(image)}" />
<meta name="twitter:card" content="summary" />
${verification.join('\n')}
<meta name="theme-color" content="#1d2b44" />
<link rel="icon" type="image/svg+xml" href="/favicon.svg" />
<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png" />
<link rel="sitemap" type="application/xml" href="/sitemap.xml" />
<link rel="stylesheet" href="/site.css" />
<script src="/site.js" defer></script>
${jsonLd({ '@context': 'https://schema.org', '@graph': graph })}
</head>
<body>
<a class="skip" href="#contenido">Saltar al contenido</a>
<header class="top">
  <a class="brand" href="/" aria-label="${esc(site.brand)}, inicio"><span class="brand-mark" aria-hidden="true">🏠</span>${esc(site.brand)}</a>
  <nav aria-label="Principal">
    ${NAV.map(([href, label]) => `<a href="${href}"${href === path ? ' aria-current="page"' : ''}>${label}</a>`).join('')}
    <a class="nav-app" href="/inicio" data-app-link>Entrar</a>
  </nav>
</header>
<main id="contenido">
${body}
</main>
<footer class="foot">
  <div class="foot-grid">
    <div>
      <p class="foot-brand">${esc(site.brand)}</p>
      <p>${esc(site.tagline)}.</p>
      ${site.contactEmail ? `<p>Contacto: <a href="mailto:${esc(site.contactEmail)}">${esc(site.contactEmail)}</a></p>` : ''}
    </div>
    <nav aria-label="Pie de página">
      <a href="/precios">Precios</a>
      <a href="/preguntas-frecuentes">Preguntas frecuentes</a>
      <a href="/sobre-nosotros">Sobre nosotros</a>
      <a href="/privacidad">Privacidad</a>
      <a href="/terminos">Términos</a>
    </nav>
  </div>
  <p class="foot-meta">Página actualizada el <time datetime="${modified}">${longDate(modified)}</time>${site.ownerName ? `. Responsable: ${esc(site.ownerName)}` : ''}.</p>
</footer>
</body>
</html>`
}

// Bloque «respuesta corta»: la frase que un buscador o asistente puede citar.
const answer = (text) => `<p class="answer">${esc(text)}</p>`

/* ---------------- páginas ---------------- */

function softwareSchema(base, site) {
  const plan = planSettings()
  return {
    '@type': 'SoftwareApplication',
    '@id': base + '/#app',
    name: site.brand,
    description: site.tagline,
    applicationCategory: 'LifestyleApplication',
    operatingSystem: 'Web, Android, iOS',
    inLanguage: 'es',
    url: base + '/',
    publisher: { '@id': base + '/#organizacion' },
    offers: [
      { '@type': 'Offer', name: 'Plan Gratis', price: '0', priceCurrency: plan.currency.toUpperCase(), url: base + '/precios' },
      { '@type': 'Offer', name: 'Plan Completo (pago único por hogar)', price: (plan.priceCents / 100).toFixed(2), priceCurrency: plan.currency.toUpperCase(), url: base + '/precios' },
    ],
    featureList: [...FREE_FEATURES, ...Object.values(PLAN_FEATURES)],
  }
}

function faqList(faqs, { open = false } = {}) {
  return faqs
    .map(
      (f) => `
      <details class="faq"${open ? ' open' : ''} id="p-${esc(f.id)}">
        <summary><h3>${esc(f.question)}</h3></summary>
        <div class="faq-a">${paragraphs(f.answer)}</div>
      </details>`,
    )
    .join('')
}

function planTable() {
  const plan = planSettings()
  return `
    <div class="plans">
      <section class="plan" aria-labelledby="plan-gratis">
        <h3 id="plan-gratis">Gratis</h3>
        <p class="plan-price">${price(0, plan.currency)}<span> para siempre</span></p>
        <ul>${FREE_FEATURES.map((f) => `<li>${esc(f.replace('Hasta 4 personas', `Hasta ${plan.freeMemberLimit} personas`))}</li>`).join('')}</ul>
        <a class="btn btn-quiet" href="/inicio?crear=1">Crear mi hogar gratis</a>
      </section>
      <section class="plan plan-full" aria-labelledby="plan-completo">
        <h3 id="plan-completo">Completo</h3>
        <p class="plan-price">${price(plan.priceCents, plan.currency)}<span> una sola vez por hogar</span></p>
        <ul><li>Todo lo del plan Gratis</li>${Object.values(PLAN_FEATURES).map((f) => `<li>${esc(f)}</li>`).join('')}</ul>
        <a class="btn" href="/inicio?crear=1">Empezar gratis</a>
      </section>
    </div>
    ${plan.launchNote ? `<p class="note-line">${esc(plan.launchNote)}</p>` : ''}`
}

function homePage(req) {
  const site = siteSettings()
  const base = siteBase(req, site)
  const plan = planSettings()
  const faqs = listFaqs().slice(0, 6)
  const body = `
  <section class="hero">
    <div class="hero-copy">
      <h1>Lo que falta en casa, lo que toca hacer y lo que se debe, en una sola app.</h1>
      ${answer(`${site.brand} es una app web para organizar la casa en familia o entre compañeros de piso: lista de la compra compartida, tareas con turnos, gastos divididos con balance y agenda. Es gratis para empezar y el plan Completo se paga una sola vez.`)}
      <div class="cta">
        <a class="btn" href="/inicio?crear=1" data-create-link>Crear mi hogar gratis</a>
        <a class="btn btn-quiet" href="/precios">Ver precios</a>
      </div>
      <p class="small">Sin correo ni contraseña: cada persona entra con un PIN de 4 dígitos.</p>
    </div>
    <figure class="fridge" aria-labelledby="demo-title">
      <div class="note">
        <span class="magnet" aria-hidden="true"></span>
        <p class="note-title" id="demo-title">Lo que falta</p>
        <form class="demo" data-demo>
          <label for="demo-input">Pruébalo: escribe lo que falta, separado por comas</label>
          <div class="demo-row"><input id="demo-input" type="text" autocomplete="off" placeholder="2 leche, pan, detergente" /><button type="submit">Añadir</button></div>
        </form>
        <ul class="note-list" data-demo-list aria-live="polite">
          <li data-cat="🥛">2 L de leche</li>
          <li data-cat="🥖">Pan de molde</li>
          <li data-cat="🍎">1 kg de manzanas</li>
          <li data-cat="🧽" class="done">Lavavajillas</li>
        </ul>
      </div>
      <figcaption>Así se ve la lista de tu casa: ordenada por pasillos y tachada cuando alguien lo compra.</figcaption>
    </figure>
  </section>

  <section class="qa" aria-labelledby="q-que-es">
    <h2 id="q-que-es">¿Qué es ${esc(site.brand)}?</h2>
    ${answer(`Es el panel compartido de tu casa: un único sitio donde toda la familia ve qué hay que comprar, qué tareas tocan hoy y quién debe dinero a quién, desde el móvil o el ordenador.`)}
    <p>Lo creamos para dejar de repartir la casa entre un grupo de WhatsApp, una hoja de cálculo y la memoria de cada uno. Funciona en el navegador, se instala en la pantalla de inicio como una app y sigue funcionando sin conexión.</p>
  </section>

  <section class="qa" aria-labelledby="q-funciones">
    <h2 id="q-funciones">¿Qué puede hacer tu casa con ${esc(site.brand)}?</h2>
    <dl class="features">
      <div><dt>🛒 Lista de la compra compartida</dt><dd>Escribe «2 leche, pan» y se separa en productos con su cantidad, ordenados por pasillos. Recuerda lo de siempre y se envía por WhatsApp.</dd></div>
      <div><dt>✅ Tareas con turnos</dt><dd>Tareas que se repiten, recordatorios por la mañana y turnos que pasan solos a la siguiente persona. Se ve lo que ha hecho cada uno esta semana.</dd></div>
      <div><dt>💶 Gastos compartidos</dt><dd>Quién pagó, entre quiénes se reparte y el balance de quién debe a quién, compensado. Gastos fijos que se apuntan solos y presupuesto del mes.</dd></div>
      <div><dt>📅 Agenda familiar</dt><dd>Médicos, cumpleaños y extraescolares, con repeticiones y aviso en el resumen de la mañana de quien corresponda.</dd></div>
      <div><dt>🍽️ Menú semanal</dt><dd>Planifica comidas y cenas y pasa los ingredientes a la lista de la compra con un toque.</dd></div>
      <div><dt>📡 Sin conexión</dt><dd>En el súper sin cobertura también puedes tachar y añadir; se envía todo al volver la red.</dd></div>
    </dl>
  </section>

  <section class="qa" aria-labelledby="q-empezar">
    <h2 id="q-empezar">¿Cómo se empieza?</h2>
    ${answer('En dos minutos: creas el hogar, compartes el enlace y cada persona entra con su PIN.')}
    <ol class="steps">
      <li><strong>Crea tu hogar</strong> con tu nombre y un PIN de 4 dígitos.</li>
      <li><strong>Comparte el enlace de invitación</strong> por WhatsApp con tu familia o tus compañeros de piso.</li>
      <li><strong>Apuntad lo que falta y lo que toca.</strong> Todos lo veis al momento, también sin conexión.</li>
    </ol>
  </section>

  <section class="qa" aria-labelledby="q-precio">
    <h2 id="q-precio">¿Cuánto cuesta?</h2>
    ${answer(`Es gratis para hasta ${plan.freeMemberLimit} personas, sin límite de tiempo. El plan Completo cuesta ${price(plan.priceCents, plan.currency)} una sola vez por hogar, sin cuotas mensuales.`)}
    ${planTable()}
  </section>

  <section class="qa" aria-labelledby="q-diferencia">
    <h2 id="q-diferencia">¿Por qué ${esc(site.brand)} y no varias apps sueltas?</h2>
    ${answer('Porque junta en un solo sitio lo que normalmente se reparte entre tres herramientas, y todos ven lo mismo al momento.')}
    <div class="table-wrap">
      <table>
        <caption>Comparación con las formas más habituales de organizar una casa</caption>
        <thead><tr><th scope="col">Qué necesitas</th><th scope="col">${esc(site.brand)}</th><th scope="col">Grupo de WhatsApp y hoja de cálculo</th><th scope="col">Una app distinta para cada cosa</th></tr></thead>
        <tbody>
          <tr><th scope="row">Lista de la compra ordenada por pasillos</th><td>Sí, automática</td><td>A mano</td><td>Según la app</td></tr>
          <tr><th scope="row">Saber qué se ha comprado ya</th><td>Al momento, para todos</td><td>Hay que leer el chat</td><td>Sí, en esa app</td></tr>
          <tr><th scope="row">Tareas por turnos y recordatorios</th><td>Sí</td><td>No</td><td>En otra app</td></tr>
          <tr><th scope="row">Gastos con balance de quién debe a quién</th><td>Sí, compensado</td><td>Fórmulas a mano</td><td>En otra app</td></tr>
          <tr><th scope="row">Todo en un solo sitio</th><td>Sí</td><td>No</td><td>No</td></tr>
          <tr><th scope="row">Funciona sin conexión</th><td>Sí</td><td>Solo leer</td><td>Según la app</td></tr>
          <tr><th scope="row">Cuentas para cada persona</th><td>Un PIN, sin correo</td><td>No hace falta</td><td>Correo y contraseña en cada app</td></tr>
        </tbody>
      </table>
    </div>
  </section>

  <section class="qa" aria-labelledby="q-faq">
    <h2 id="q-faq">Preguntas frecuentes</h2>
    ${faqList(faqs)}
    <p><a href="/preguntas-frecuentes">Ver todas las preguntas frecuentes</a></p>
  </section>

  ${site.ownerName ? `
  <section class="qa author" aria-labelledby="q-quien">
    <h2 id="q-quien">¿Quién está detrás?</h2>
    <p><strong>${esc(site.ownerName)}</strong>, ${esc(site.ownerRole)}. ${esc(site.ownerBio)}</p>
    <p><a href="/sobre-nosotros">Conoce más sobre nosotros y cómo cuidamos tus datos</a></p>
  </section>` : ''}

  <section class="closing">
    <h2>Empieza hoy con tu casa</h2>
    <p>Gratis, en dos minutos y sin descargar nada.</p>
    <a class="btn" href="/inicio?crear=1">Crear mi hogar gratis</a>
  </section>`
  return layout(req, { path: '/', body, schema: [softwareSchema(base, site)] })
}

function pricingPage(req) {
  const site = siteSettings()
  const base = siteBase(req, site)
  const plan = planSettings()
  const faqs = listFaqs().filter((f) => f.category === 'Precio')
  const body = `
  <article class="page">
    <h1>Precios de ${esc(site.brand)}</h1>
    ${answer(`${site.brand} tiene dos planes: Gratis, para siempre y hasta ${plan.freeMemberLimit} personas, y Completo, que cuesta ${price(plan.priceCents, plan.currency)} una sola vez por hogar y lo desbloquea todo para toda la casa. No hay suscripciones ni cuotas mensuales.`)}
    ${planTable()}
    <h2>¿Qué incluye cada plan?</h2>
    <div class="table-wrap">
      <table>
        <caption>Funciones por plan</caption>
        <thead><tr><th scope="col">Función</th><th scope="col">Gratis</th><th scope="col">Completo</th></tr></thead>
        <tbody>
          ${FREE_FEATURES.map((f) => `<tr><th scope="row">${esc(f.replace('Hasta 4 personas', `Hasta ${plan.freeMemberLimit} personas`))}</th><td>Sí</td><td>Sí</td></tr>`).join('')}
          ${Object.values(PLAN_FEATURES).map((f) => `<tr><th scope="row">${esc(f)}</th><td>No</td><td>Sí</td></tr>`).join('')}
        </tbody>
      </table>
    </div>
    <h2>¿Cómo se paga?</h2>
    <p>${stripeEnabled() ? 'Desde la app, en Ajustes, con tarjeta a través de Stripe. Panel Hogar no ve ni guarda los datos de tu tarjeta y el plan se activa en cuanto termina el pago.' : `El pago en línea se activará muy pronto desde la app, en Ajustes.${site.contactEmail ? ` Si quieres el plan Completo ya, escríbenos a <a href="mailto:${esc(site.contactEmail)}">${esc(site.contactEmail)}</a>.` : ''}`}</p>
    ${faqs.length ? `<h2>Preguntas sobre el precio</h2>${faqList(faqs, { open: true })}` : ''}
  </article>`
  return layout(req, { path: '/precios', body, schema: [softwareSchema(base, site)] })
}

function faqPage(req) {
  const site = siteSettings()
  const faqs = listFaqs()
  const groups = [...new Set(faqs.map((f) => f.category || 'Otras preguntas'))]
  const body = `
  <article class="page">
    <h1>Preguntas frecuentes sobre ${esc(site.brand)}</h1>
    ${answer(`Aquí respondemos de forma directa a lo que más nos preguntan sobre ${site.brand}: qué es, cuánto cuesta, cómo funciona la lista de la compra, los gastos y las tareas, la privacidad y en qué se diferencia de otras formas de organizar la casa.`)}
    <nav class="toc" aria-label="Temas">${groups.map((g) => `<a href="#${slug(g)}">${esc(g)}</a>`).join('')}</nav>
    ${groups.map((g) => `<section aria-labelledby="${slug(g)}"><h2 id="${slug(g)}">${esc(g)}</h2>${faqList(faqs.filter((f) => (f.category || 'Otras preguntas') === g), { open: true })}</section>`).join('')}
    <p class="small">¿No encuentras tu pregunta? ${site.contactEmail ? `Escríbenos a <a href="mailto:${esc(site.contactEmail)}">${esc(site.contactEmail)}</a>.` : 'Escríbenos desde la página Sobre nosotros.'}</p>
  </article>`
  const schema = [{ '@type': 'FAQPage', mainEntity: faqs.map((f) => ({ '@type': 'Question', name: f.question, acceptedAnswer: { '@type': 'Answer', text: f.answer } })) }]
  return layout(req, { path: '/preguntas-frecuentes', body, schema })
}

const slug = (text) =>
  String(text)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')

function aboutPage(req) {
  const site = siteSettings()
  const body = `
  <article class="page">
    <h1>Sobre ${esc(site.brand)}</h1>
    ${answer(`${site.brand} es una app para organizar la casa${site.ownerName ? ` creada por ${site.ownerName}` : ''}${site.country ? ` en ${site.country}` : ''}. Nació para que una familia deje de coordinar la compra, las tareas y los gastos entre varios chats y hojas de cálculo.`)}
    ${site.ownerName ? `
    <section aria-labelledby="autor" id="autor-info">
      <h2 id="autor">Quién la hace</h2>
      <p><strong>${esc(site.ownerName)}</strong>, ${esc(site.ownerRole)}.</p>
      ${paragraphs(site.ownerBio)}
      ${site.ownerUrl ? `<p><a href="${esc(site.ownerUrl)}" rel="author">Perfil profesional de ${esc(site.ownerName)}</a></p>` : ''}
    </section>` : ''}
    <section aria-labelledby="por-que">
      <h2 id="por-que">Por qué existe</h2>
      <p>En casi todas las casas la organización se reparte entre un grupo de WhatsApp, notas sueltas y la memoria de quien más carga lleva. ${esc(site.brand)} junta la lista de la compra, las tareas, los gastos y la agenda en un sitio que toda la familia ve igual y al momento.</p>
    </section>
    <section aria-labelledby="datos">
      <h2 id="datos">Cómo cuidamos los datos de tu casa</h2>
      <ul>
        <li>Solo las personas de tu hogar ven sus datos; los gastos pueden ser privados entre quienes participan.</li>
        <li>Los PIN no se guardan tal cual, solo una huella protegida, y los perfiles se bloquean tras varios intentos fallidos.</li>
        <li>Se hacen copias de seguridad automáticas cada día.</li>
        <li>No hay publicidad ni vendemos datos. El negocio es el plan Completo, de pago único.</li>
        <li>Los pagos los procesa Stripe; nunca vemos los datos de tu tarjeta.</li>
      </ul>
      <p>Más detalles en la <a href="/privacidad">política de privacidad</a>.</p>
    </section>
    <section aria-labelledby="contacto">
      <h2 id="contacto">Contacto</h2>
      ${site.contactEmail ? `<p>Escríbenos a <a href="mailto:${esc(site.contactEmail)}">${esc(site.contactEmail)}</a>. </p>` : '<p>Pronto publicaremos aquí un correo de contacto.</p>'}
      ${site.legalName ? `<p>Titular: ${esc(site.legalName)}${site.taxId ? `, ${esc(site.taxId)}` : ''}${site.address ? `, ${esc(site.address)}` : ''}.</p>` : ''}
    </section>
    <section aria-labelledby="editorial">
      <h2 id="editorial">Cómo escribimos esta web</h2>
      <p>Las respuestas de esta web describen solo lo que ${esc(site.brand)} hace hoy. Cuando algo cambia, actualizamos la página y su fecha de actualización, que aparece al pie.</p>
    </section>
  </article>`
  return layout(req, { path: '/sobre-nosotros', body, schema: [{ '@type': 'AboutPage', '@id': siteBase(req, site) + '/sobre-nosotros#pagina-sobre', about: { '@id': siteBase(req, site) + '/#organizacion' } }] })
}

function ownerLine(site) {
  const who = site.legalName || site.ownerName || site.brand
  return `${esc(who)}${site.taxId ? ` (${esc(site.taxId)})` : ''}${site.address ? `, ${esc(site.address)}` : ''}${site.contactEmail ? `. Contacto: <a href="mailto:${esc(site.contactEmail)}">${esc(site.contactEmail)}</a>` : ''}`
}

function privacyPage(req) {
  const site = siteSettings()
  const body = `
  <article class="page legal">
    <h1>Política de privacidad</h1>
    ${answer(`${site.brand} guarda solo lo necesario para que tu casa funcione: los nombres de los perfiles, lo que apuntáis (compra, tareas, gastos, agenda y menú) y los datos técnicos para mantener la sesión y enviar avisos. No vendemos datos ni mostramos publicidad.`)}
    <h2>Responsable</h2>
    <p>${ownerLine(site)}.</p>
    <h2>Qué datos guardamos</h2>
    <ul>
      <li>Del hogar: su nombre y su código.</li>
      <li>De cada perfil: nombre, color o avatar y una huella protegida del PIN (nunca el PIN tal cual).</li>
      <li>Lo que la casa apunta: compra, tareas, gastos y sus repartos, fotos de tickets, agenda y menú.</li>
      <li>Para las notificaciones: la suscripción de aviso del navegador de cada móvil que las active.</li>
      <li>Para los pagos: el importe, la fecha y el correo que des a Stripe. Los datos de tarjeta los trata solo Stripe.</li>
    </ul>
    <h2>Para qué los usamos</h2>
    <p>Para prestar el servicio que pides (base legal: ejecución del contrato), para cobrar el plan Completo y cumplir obligaciones fiscales (obligación legal) y para mantener la seguridad, como bloquear perfiles tras intentos fallidos (interés legítimo).</p>
    <h2>Cuánto tiempo</h2>
    <p>Mientras el hogar exista. Si pides borrarlo, se elimina; antes guardamos una copia de seguridad temporal por si fue un error. Las copias diarias se renuevan y las antiguas se borran.</p>
    <h2>Con quién se comparten</h2>
    <p>Con los proveedores necesarios para funcionar: el alojamiento del servidor, el almacenamiento de copias de seguridad, Stripe para los pagos y el servicio de notificaciones del navegador. Nunca con anunciantes.</p>
    <h2>Cookies</h2>
    <p>No usamos cookies de publicidad ni de seguimiento. La app guarda en tu dispositivo la sesión, la última información recibida (para usarla sin conexión) y tus preferencias, como el tema claro u oscuro.</p>
    <h2>Tus derechos</h2>
    <p>Puedes pedir acceso, rectificación, supresión, portabilidad, oposición o limitación del tratamiento escribiendo ${site.contactEmail ? `a <a href="mailto:${esc(site.contactEmail)}">${esc(site.contactEmail)}</a>` : 'al correo de contacto'}. Si no quedas satisfecho, puedes reclamar ante la autoridad de protección de datos de tu país.</p>
  </article>`
  return layout(req, { path: '/privacidad', body })
}

function termsPage(req) {
  const site = siteSettings()
  const plan = planSettings()
  const body = `
  <article class="page legal">
    <h1>Términos de uso</h1>
    ${answer(`Al crear un hogar en ${site.brand} aceptas estas condiciones. El plan Gratis no caduca; el plan Completo se paga una sola vez por hogar (${price(plan.priceCents, plan.currency)}) y queda activo mientras el servicio exista.`)}
    <h2>Titular del servicio</h2>
    <p>${ownerLine(site)}.</p>
    <h2>Cuentas de hogar</h2>
    <p>Quien crea el hogar es su administrador y puede añadir o quitar personas. Cada persona es responsable de no compartir su PIN.</p>
    <h2>Planes y pagos</h2>
    <p>El plan Gratis incluye las funciones descritas en <a href="/precios">Precios</a>, con un máximo de ${plan.freeMemberLimit} personas. El plan Completo es un pago único por hogar, no una suscripción: no se renueva ni genera cobros posteriores.</p>
    <h2>Desistimiento y reembolsos</h2>
    <p>Al tratarse de contenido digital que se activa en el momento, al pagar aceptas que el plan empiece al instante y, con ello, que no se aplique el plazo de desistimiento. Si tienes cualquier problema con un pago, escríbenos y lo revisamos.</p>
    <h2>Uso aceptable</h2>
    <p>No se permite usar ${esc(site.brand)} para actividades ilegales ni para intentar acceder a hogares ajenos.</p>
    <h2>Disponibilidad y responsabilidad</h2>
    <p>Hacemos copias de seguridad diarias y trabajamos para que el servicio esté siempre disponible, pero puede haber interrupciones puntuales. ${esc(site.brand)} es una herramienta de organización: los cálculos de gastos son orientativos y no sustituyen un asesoramiento financiero.</p>
    <h2>Cambios</h2>
    <p>Si cambian estas condiciones, actualizaremos esta página y su fecha. Los cambios no afectan a lo ya pagado.</p>
  </article>`
  return layout(req, { path: '/terminos', body })
}

const RENDERERS = {
  '/': homePage,
  '/precios': pricingPage,
  '/preguntas-frecuentes': faqPage,
  '/sobre-nosotros': aboutPage,
  '/privacidad': privacyPage,
  '/terminos': termsPage,
}

/* ---------------- sitemap, robots, llms.txt ---------------- */

function sitemap(req) {
  const base = siteBase(req)
  const modified = lastModified(siteSettings())
  const urls = Object.keys(PAGES).filter((p) => !pageSeo(p).noindex)
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((p) => `  <url><loc>${esc(base + p)}</loc><lastmod>${modified}</lastmod></url>`).join('\n')}
</urlset>
`
}

function robots(req) {
  const base = siteBase(req)
  return `# Web pública: todo indexable. El panel privado de cada casa y la API no.
User-agent: *
Allow: /
Disallow: /api/
Disallow: /admin
Disallow: /inicio
Disallow: /compras
Disallow: /tareas
Disallow: /gastos
Disallow: /agenda
Disallow: /actividad

# Asistentes y buscadores de IA: bienvenidos a la web pública.
User-agent: GPTBot
User-agent: OAI-SearchBot
User-agent: ChatGPT-User
User-agent: ClaudeBot
User-agent: Claude-SearchBot
User-agent: PerplexityBot
User-agent: Google-Extended
User-agent: Applebot-Extended
Allow: /
Disallow: /api/
Disallow: /admin
Disallow: /inicio

Sitemap: ${base}/sitemap.xml
`
}

function llmsTxt(req) {
  const site = siteSettings()
  const base = siteBase(req, site)
  const plan = planSettings()
  const faqs = listFaqs()
  return `# ${site.brand}

> ${site.tagline}. App web en español para familias y pisos compartidos: lista de la compra compartida, tareas con turnos, gastos divididos con balance, agenda familiar y menú semanal. Plan Gratis sin límite de tiempo (hasta ${plan.freeMemberLimit} personas) y plan Completo de pago único: ${price(plan.priceCents, plan.currency)} por hogar.

## Páginas
- [Inicio](${base}/): qué es y qué hace
- [Precios](${base}/precios): planes Gratis y Completo
- [Preguntas frecuentes](${base}/preguntas-frecuentes): respuestas directas
- [Sobre nosotros](${base}/sobre-nosotros): quién la hace, privacidad y contacto
- [Privacidad](${base}/privacidad)
- [Términos](${base}/terminos)

## Datos clave
- Funciona en el navegador y se instala en Android e iPhone desde «Añadir a pantalla de inicio».
- Cada persona entra con un PIN de 4 dígitos; no hace falta correo.
- Funciona sin conexión y sincroniza al volver la red.
- Plan Completo: ${Object.values(PLAN_FEATURES).join('; ')}.
- Sin publicidad. Pagos con Stripe.
${site.ownerName ? `- Responsable: ${site.ownerName}, ${site.ownerRole}.\n` : ''}${site.contactEmail ? `- Contacto: ${site.contactEmail}\n` : ''}
## Preguntas frecuentes
${faqs.map((f) => `### ${f.question}\n${f.answer}\n`).join('\n')}`
}

/* ---------------- auditoría SEO ---------------- */

function auditPage(req, path) {
  const seo = pageSeo(path)
  const html = RENDERERS[path](req)
  const checks = []
  const add = (ok, label, help = '') => checks.push({ ok, label, help })
  add(seo.title.length >= 30 && seo.title.length <= 65, `Título de ${seo.title.length} caracteres`, 'Lo ideal: entre 30 y 65.')
  add(seo.description.length >= 70 && seo.description.length <= 165, `Descripción de ${seo.description.length} caracteres`, 'Lo ideal: entre 70 y 165.')
  const h1 = (html.match(/<h1[\s>]/g) || []).length
  add(h1 === 1, `${h1} encabezado H1`, 'Debe haber exactamente uno.')
  add(/class="answer"/.test(html), 'Tiene respuesta corta al principio', 'Ayuda a que buscadores y asistentes de IA la citen.')
  let ldOk = true
  for (const m of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
    try {
      JSON.parse(m[1])
    } catch {
      ldOk = false
    }
  }
  add(ldOk, 'Datos estructurados válidos (JSON-LD)')
  add(!/<img(?![^>]*\balt=)[^>]*>/.test(html), 'Todas las imágenes tienen texto alternativo')
  add(!seo.noindex, seo.noindex ? 'Marcada como «no indexar»' : 'Indexable', 'Si no es a propósito, quita «no indexar».')
  return { path, name: seo.name, checks }
}

function auditSite(req) {
  const site = siteSettings()
  const faqs = listFaqs()
  const global = []
  const add = (ok, label, help = '') => global.push({ ok, label, help })
  add(/^https:\/\//.test(site.siteUrl), 'Dirección pública con HTTPS configurada', 'Pon la URL definitiva (p. ej. https://panelhogar.app) en Ajustes del sitio. Se usa en canonical, sitemap y datos estructurados.')
  add(Boolean(site.ownerName), 'Responsable identificado (E-E-A-T)', 'Nombre real de quien está detrás: es clave para la confianza.')
  add(Boolean(site.ownerBio && site.ownerBio.length > 80), 'Biografía del responsable', 'Cuenta tu experiencia y por qué hiciste la app (más de 80 caracteres).')
  add(Boolean(site.ownerUrl), 'Perfil profesional enlazado', 'Por ejemplo, tu LinkedIn.')
  add(Boolean(site.contactEmail), 'Correo de contacto visible', 'Necesario para confianza, privacidad y soporte.')
  add(Boolean(site.legalName || site.ownerName), 'Titular legal en privacidad y términos')
  add(site.sameAs.length > 0, 'Perfiles sociales enlazados (sameAs)', 'Ayuda a que los buscadores relacionen la marca.')
  add(faqs.length >= 8, `${faqs.length} preguntas frecuentes publicadas`, 'Recomendado: 8 o más.')
  add(Boolean(site.verification.google), 'Verificación de Google Search Console')
  add(Boolean(site.verification.bing), 'Verificación de Bing Webmaster Tools', 'Bing también alimenta a ChatGPT y Copilot.')
  add(stripeEnabled(), 'Pago en línea activo (Stripe)', 'Define STRIPE_SECRET_KEY y STRIPE_WEBHOOK_SECRET en el servidor.')
  return { global, pages: Object.keys(PAGES).map((p) => auditPage(req, p)) }
}

/* ---------------- IndexNow ---------------- */

async function pingIndexNow(req) {
  const site = siteSettings()
  if (!/^https:\/\//.test(site.siteUrl)) throw new Error('Primero configura la dirección pública con https:// en Ajustes del sitio.')
  const base = site.siteUrl.replace(/\/+$/, '')
  const urlList = Object.keys(PAGES).filter((p) => !pageSeo(p).noindex).map((p) => base + p)
  const res = await fetch('https://api.indexnow.org/indexnow', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify({ host: new URL(base).host, key: site.indexNowKey, keyLocation: `${base}/${site.indexNowKey}.txt`, urlList }),
    signal: AbortSignal.timeout(15_000),
  })
  if (![200, 202].includes(res.status)) throw new Error(`IndexNow respondió ${res.status}.`)
  saveSetting('indexnow', { lastAt: nowIso(), urls: urlList.length })
  return urlList.length
}

/* ---------------- rutas ---------------- */

const URL_RE = /^https?:\/\/[^\s<>"']+$/i
const EMAIL_RE = /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/
const text = (v, max) => String(v ?? '').trim().slice(0, max)

export function registerSiteRoutes(app, { adminAuth }) {
  for (const [path, render] of Object.entries(RENDERERS)) {
    app.get(path, (req, res, next) => {
      // Enlaces de invitación antiguos («/?casa=…») van al panel.
      if (path === '/' && req.query.casa) return res.redirect(302, '/inicio?casa=' + encodeURIComponent(String(req.query.casa)))
      if (path !== '/' && req.path.endsWith('/')) return next()
      res.set('Cache-Control', 'public, max-age=300')
      res.type('html').send(render(req))
    })
  }
  app.get('/sitemap.xml', (req, res) => res.type('application/xml').send(sitemap(req)))
  app.get('/robots.txt', (req, res) => res.type('text/plain').send(robots(req)))
  app.get('/llms.txt', (req, res) => res.type('text/plain; charset=utf-8').send(llmsTxt(req)))
  app.get('/:key.txt', (req, res, next) => {
    const key = siteSettings().indexNowKey
    if (req.params.key !== key) return next()
    res.type('text/plain').send(key)
  })

  /* ---- superadmin ---- */

  app.get('/api/admin/site', adminAuth, (_req, res) => {
    const pages = Object.fromEntries(Object.keys(PAGES).map((p) => [p, pageSeo(p)]))
    res.json({ site: siteSettings(), pages, defaults: PAGES, faqs: listFaqs(true), indexNow: getSetting('indexnow') })
  })

  app.put('/api/admin/site', adminAuth, (req, res) => {
    const b = req.body || {}
    const current = siteSettings()
    const siteUrl = text(b.siteUrl, 200).replace(/\/+$/, '')
    if (siteUrl && !URL_RE.test(siteUrl)) return res.status(400).json({ error: 'La dirección pública debe empezar por https://' })
    const contactEmail = text(b.contactEmail, 120)
    if (contactEmail && !EMAIL_RE.test(contactEmail)) return res.status(400).json({ error: 'El correo de contacto no es válido.' })
    const ownerUrl = text(b.ownerUrl, 300)
    if (ownerUrl && !URL_RE.test(ownerUrl)) return res.status(400).json({ error: 'El enlace del perfil debe empezar por https://' })
    const sameAs = (Array.isArray(b.sameAs) ? b.sameAs : String(b.sameAs || '').split(/\s+/)).map((u) => text(u, 300)).filter(Boolean)
    if (sameAs.some((u) => !URL_RE.test(u))) return res.status(400).json({ error: 'Cada perfil social debe ser un enlace que empiece por https://' })
    const ogImage = text(b.ogImage, 300) || SITE_DEFAULTS.ogImage
    if (!/^(\/[^\s<>"']*|https?:\/\/[^\s<>"']+)$/.test(ogImage)) return res.status(400).json({ error: 'La imagen para redes debe ser una ruta (/…) o un enlace https://' })
    const verification = {}
    for (const k of Object.keys(SITE_DEFAULTS.verification)) {
      const v = text(b.verification?.[k], 120)
      if (v && !/^[A-Za-z0-9_\-.=:]+$/.test(v)) return res.status(400).json({ error: `El código de verificación de ${k} solo puede tener letras, números y - _ . = :` })
      verification[k] = v
    }
    const launchedAt = /^\d{4}-\d{2}-\d{2}$/.test(b.launchedAt || '') ? b.launchedAt : current.launchedAt
    saveSetting('site', {
      ...current,
      siteUrl,
      brand: text(b.brand, 60) || SITE_DEFAULTS.brand,
      tagline: text(b.tagline, 160) || SITE_DEFAULTS.tagline,
      ownerName: text(b.ownerName, 80),
      ownerRole: text(b.ownerRole, 120) || SITE_DEFAULTS.ownerRole,
      ownerBio: text(b.ownerBio, 1200),
      ownerUrl,
      contactEmail,
      legalName: text(b.legalName, 120),
      taxId: text(b.taxId, 40),
      address: text(b.address, 200),
      country: text(b.country, 60),
      sameAs,
      ogImage,
      launchedAt,
      verification,
      updatedAt: nowIso(),
    })
    res.json({ ok: true })
  })

  app.put('/api/admin/seo/pages', adminAuth, (req, res) => {
    const out = {}
    for (const path of Object.keys(PAGES)) {
      const p = req.body?.[path]
      if (!p) continue
      const entry = {}
      if (text(p.title, 90)) entry.title = text(p.title, 90)
      if (text(p.description, 200)) entry.description = text(p.description, 200)
      if (p.noindex) entry.noindex = true
      out[path] = entry
    }
    saveSetting('seo_pages', out)
    const site = siteSettings()
    saveSetting('site', { ...site, updatedAt: nowIso() })
    res.json({ ok: true })
  })

  const readFaq = (b) => ({ question: text(b?.question, 200), answer: String(b?.answer ?? '').trim().slice(0, 3000), category: text(b?.category, 60), published: b?.published !== false })
  app.post('/api/admin/faqs', adminAuth, (req, res) => {
    const f = readFaq(req.body)
    if (!f.question || !f.answer) return res.status(400).json({ error: 'Escribe la pregunta y la respuesta.' })
    const position = (db.prepare('SELECT MAX(position) AS p FROM faqs').get()?.p ?? -1) + 1
    const id = uid()
    db.prepare('INSERT INTO faqs (id, category, question, answer, position, published, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(id, f.category, f.question, f.answer, position, f.published ? 1 : 0, nowIso())
    res.status(201).json({ ok: true, id })
  })
  app.patch('/api/admin/faqs/:id', adminAuth, (req, res) => {
    const f = readFaq(req.body)
    if (!f.question || !f.answer) return res.status(400).json({ error: 'Escribe la pregunta y la respuesta.' })
    const r = db.prepare('UPDATE faqs SET category = ?, question = ?, answer = ?, published = ?, updated_at = ? WHERE id = ?').run(f.category, f.question, f.answer, f.published ? 1 : 0, nowIso(), req.params.id)
    if (!r.changes) return res.status(404).json({ error: 'Esa pregunta ya no existe.' })
    res.json({ ok: true })
  })
  app.delete('/api/admin/faqs/:id', adminAuth, (req, res) => {
    db.prepare('DELETE FROM faqs WHERE id = ?').run(req.params.id)
    res.json({ ok: true })
  })
  app.post('/api/admin/faqs/order', adminAuth, (req, res) => {
    const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(String) : []
    const update = db.prepare('UPDATE faqs SET position = ? WHERE id = ?')
    ids.forEach((id, i) => update.run(i, id))
    res.json({ ok: true })
  })

  app.get('/api/admin/seo/audit', adminAuth, (req, res) => res.json(auditSite(req)))

  app.post('/api/admin/seo/indexnow', adminAuth, async (req, res) => {
    try {
      res.json({ ok: true, count: await pingIndexNow(req) })
    } catch (error) {
      res.status(400).json({ error: error.message })
    }
  })
}
