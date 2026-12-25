# Optional: run the same code on any box that has Docker.
FROM node:22-alpine
WORKDIR /app
COPY server/package.json ./server/
RUN cd server && npm install --omit=dev
COPY . .
WORKDIR /app/server
ENV PORT=8080
EXPOSE 8080
CMD ["node", "server.js"]
