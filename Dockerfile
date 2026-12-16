# Node 22.18+ runs TypeScript directly (type stripping) and ships node:sqlite.
FROM node:22.22-slim
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --chown=node:node src ./src
COPY --chown=node:node public ./public
COPY --chown=node:node data/raw/ipl_male_csv2.zip ./data/raw/ipl_male_csv2.zip
RUN chown node:node /app/data
USER node
