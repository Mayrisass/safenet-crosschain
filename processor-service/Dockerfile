#
# BUILD CONTAINER
#

FROM node:22 AS base
WORKDIR /app

# A wildcard is used to ensure both package.json AND package-lock.json are copied
COPY package*.json ./

# Install app dependencies
RUN npm install

# Bundle app source
COPY . .

# Creates a "dist" folder with the production build
RUN npm run build

#
# PRODUCTION CONTAINER
#

FROM base AS production

# Set environment variables
ARG VERSION
ARG BUILD_NUMBER

ENV APPLICATION_VERSION=${VERSION} \
    APPLICATION_BUILD_NUMBER=${BUILD_NUMBER} \
    NODE_ENV=production

# Copy build from builder image
COPY --from=base /app/dist ./dist

# Start the server using the production build
CMD [ "node", "dist/main.js" ]
