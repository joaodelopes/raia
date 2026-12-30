# Servidor do Raia: constrói o jogo e entrega-o, com a sala, na porta 8080 (ou na de PORT).
# slim e não alpine: as ferramentas do Cloudflare (wrangler) não correm em alpine.
FROM node:24-slim AS jogo
WORKDIR /raia
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:24-alpine
WORKDIR /raia
ENV NODE_ENV=production PORT=8080
COPY --from=jogo /raia/package.json ./
COPY --from=jogo /raia/node_modules/ws ./node_modules/ws
COPY --from=jogo /raia/server ./server
COPY --from=jogo /raia/dist ./dist
USER node
EXPOSE 8080
CMD ["node", "server/servidor.ts"]
