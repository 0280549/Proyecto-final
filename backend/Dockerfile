FROM node:20-alpine

ENV NODE_ENV=production
WORKDIR /app

# Primero solo los package*.json: así Docker reutiliza la capa de dependencias
COPY package*.json ./
RUN npm install --omit=dev && npm cache clean --force

COPY src ./src

# El backend escucha en 8001 (variable PORT); solo Nginx lo publica hacia afuera
ENV PORT=8001
EXPOSE 8001

USER node
CMD ["node", "src/server.js"]
