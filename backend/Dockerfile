FROM node:24-alpine
RUN apk upgrade --no-cache
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY --chown=node:node src ./src
COPY --chown=node:node db ./db
COPY --chown=node:node test ./test
USER node
EXPOSE 3000
CMD ["npm", "start"]
