FROM node:22-bookworm-slim
WORKDIR /app
COPY package.json ./
COPY backend/package.json backend/package.json
RUN npm install --omit=dev
COPY --chown=node:node backend/ backend/
COPY --chown=node:node dist/ dist/
ENV NODE_ENV=production PORT=3001
USER node
EXPOSE 3001
CMD ["npm","start"]
