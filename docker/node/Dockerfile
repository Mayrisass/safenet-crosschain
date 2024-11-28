FROM ghcr.io/foundry-rs/foundry:latest

RUN apk update && apk add tini
COPY ./entrypoint.sh /usr/local/bin/entrypoint.sh

ENTRYPOINT []
CMD ["tini", "/usr/local/bin/entrypoint.sh"]
