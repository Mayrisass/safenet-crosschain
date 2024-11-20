FROM ghcr.io/foundry-rs/foundry:latest

RUN apk update && apk add tini
COPY ./entrypoint.sh /usr/local/bin/entrypoint.sh
COPY ./state.json /etc/anvil/state.json

ENTRYPOINT []
CMD ["tini", "/usr/local/bin/entrypoint.sh"]
