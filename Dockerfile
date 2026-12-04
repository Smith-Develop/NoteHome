# ---- Etapa 1: compilar el CSS de Tailwind (sin CDN) ----
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm install
COPY . .
RUN npm run build:css

# ---- Etapa 2: imagen de producción ----
FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production
ENV HOST=0.0.0.0
# «Hoy» y las tareas del día se calculan con esta zona horaria.
ENV TZ=Europe/Madrid
COPY package.json package-lock.json ./
RUN npm install --omit=dev
COPY server ./server
COPY index.html ./index.html
COPY admin.html ./admin.html
COPY --from=build /app/public ./public
# Datos persistentes (base SQLite, claves VAPID y secreto de superadmin)
VOLUME ["/app/data"]
EXPOSE 3001
CMD ["node", "server/index.js"]
