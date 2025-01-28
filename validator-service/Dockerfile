#
# BUILD CONTAINER
#

FROM node:22-alpine AS base
WORKDIR /app

# Copy monorepo
COPY . .

# Install app dependencies
RUN npm ci && npm cache clean --force

# Change working directory to /app/validator-service
WORKDIR /app/validator-service

# Creates a "dist" folder with the production build
RUN npm run build

# Set Docker as a non-root user
USER node

#
# PRODUCTION CONTAINER
#

FROM base AS production
WORKDIR /app/validator-service

# Set environment variables
ARG VERSION
ARG BUILD_NUMBER

ENV APPLICATION_VERSION=${VERSION} \
    APPLICATION_BUILD_NUMBER=${BUILD_NUMBER} \
    NODE_ENV=production

# Copy build and node_modules from base image
COPY --from=base /app/validator-service/dist ./dist
COPY --from=base /app/validator-service/node_modules ./node_modules
COPY --from=base /app/nestjs-shared ./nestjs-shared

# Copy default env file
COPY --from=base /app/processor-service/.env.sample.yaml ./.env.yaml

USER node

# Start the server using the production build
CMD [ "node", "dist/main.js" ]
