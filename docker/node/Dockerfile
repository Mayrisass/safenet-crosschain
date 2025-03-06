FROM ghcr.io/foundry-rs/foundry:latest

USER root
RUN apt update && apt install -y tini

USER foundry
COPY ./entrypoint.sh /usr/local/bin/entrypoint.sh

ENTRYPOINT []
CMD ["tini", "/usr/local/bin/entrypoint.sh"]
