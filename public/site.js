// Web pública: lleva al panel a quien abre la app instalada y anima la nota
// de la portada. Todo el contenido funciona sin este archivo.
(function () {
  var standalone = window.matchMedia && matchMedia('(display-mode: standalone)').matches
  var hasSession = false
  try { hasSession = Boolean(localStorage.getItem('notehome.token')) } catch (e) { /* sin almacenamiento */ }
  // Las apps instaladas antes del cambio abren «/»: se les lleva a su panel.
  if (standalone && location.pathname === '/') { location.replace('/inicio'); return }

  document.addEventListener('DOMContentLoaded', function () {
    if (hasSession) {
      document.querySelectorAll('[data-app-link]').forEach(function (a) { a.textContent = 'Abrir mi panel' })
    }

    var form = document.querySelector('[data-demo]')
    var list = document.querySelector('[data-demo-list]')
    if (!form || !list) return
    // Un diccionario mínimo para la demo; la app usa uno mucho más completo.
    var CATS = [
      ['🥛', /leche|yogur|queso|mantequilla|nata|huevo/],
      ['🥖', /pan|barra|tostada|galleta|cereal|bolleria/],
      ['🍎', /manzana|platano|naranja|fruta|pera|uva|fresa|limon/],
      ['🥦', /tomate|lechuga|patata|cebolla|zanahoria|verdura|pimiento|ajo/],
      ['🥩', /pollo|carne|ternera|cerdo|jamon|pavo|salchicha/],
      ['🐟', /pescado|atun|salmon|merluza|gamba/],
      ['🧽', /detergente|lavavajillas|lejia|suavizante|bayeta|estropajo|friegasuelos|limpia/],
      ['🧻', /papel|servilleta|pañuelo|panuelo/],
      ['🧴', /champu|gel|desodorante|pasta de dientes|crema|jabon/],
      ['👶', /pañal|panal|toallita|potito/],
      ['🍝', /arroz|pasta|macarron|espagueti|lenteja|garbanzo|harina|aceite|sal|azucar/],
      ['🥤', /agua|zumo|refresco|cerveza|vino|cafe|te\b/],
    ]
    var norm = function (s) { return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '') }
    var category = function (name) {
      var n = norm(name)
      for (var i = 0; i < CATS.length; i++) if (CATS[i][1].test(n)) return CATS[i][0]
      return '📦'
    }
    var tidy = function (raw) {
      var text = raw.trim().replace(/\s+/g, ' ')
      var m = text.match(/^(\d+(?:[.,]\d+)?)\s*(kg|g|l|ml|ud|uds)?\s+(?:de\s+)?(.+)$/i)
      var name = m ? m[3] : text
      name = name.charAt(0).toUpperCase() + name.slice(1)
      var label = !m ? name : m[2] ? m[1] + ' ' + m[2] + ' de ' + name.toLowerCase() : m[1] + ' ' + name
      return { label: label, name: name }
    }
    form.addEventListener('submit', function (e) {
      e.preventDefault()
      var input = form.querySelector('input')
      var parts = input.value.split(/,|\by\b|\n/).map(function (s) { return s.trim() }).filter(Boolean)
      if (!parts.length) { input.focus(); return }
      parts.slice(0, 8).reverse().forEach(function (part) {
        var item = tidy(part)
        var li = document.createElement('li')
        li.textContent = item.label
        li.setAttribute('data-cat', category(item.name))
        li.className = 'is-new'
        list.insertBefore(li, list.firstChild)
      })
      while (list.children.length > 9) list.removeChild(list.lastChild)
      input.value = ''
    })
    // Tocar un producto lo tacha, como en la app.
    list.addEventListener('click', function (e) {
      if (e.target.tagName === 'LI') e.target.classList.toggle('done')
    })
  })
})()
