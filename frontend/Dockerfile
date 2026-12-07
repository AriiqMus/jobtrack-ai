# JobTrack AI frontend image for local Docker Compose: runs the Vite dev server.
# Production does not use this image; Vercel builds and hosts the frontend (spec §11.4).
FROM node:26-alpine

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .

EXPOSE 5173
CMD ["npm", "run", "dev", "--", "--host", "0.0.0.0"]
