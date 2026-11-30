FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production

# gosu permite corregir permisos del disco persistente y luego
# ejecutar la aplicación sin privilegios de administrador.
RUN apt-get update \
    && apt-get install -y --no-install-recommends gosu \
    && rm -rf /var/lib/apt/lists/*

COPY --chown=node:node package.json server.js ./
COPY --chown=node:node public ./public
RUN mkdir -p /app/data

EXPOSE 3000
# El volumen de Railway se monta DESPUÉS de construir la imagen.
# Se ajustan sus permisos al arrancar para que SQLite pueda escribir.
CMD ["sh", "-c", "chown -R node:node /app/data && exec gosu node node server.js"]
