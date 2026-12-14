# Kimono's Discord helper: Discord's Social SDK, one client per person who
# linked Discord to their Kimono account, driven by the Portal (discord_status.c
# says how). Build from the repository root, with Discord's SDK fetched into
# infra/compose/server/discord-status/sdk (the release does this from the
# private kimonoapps/discord-social-sdk repo):
#   docker build -f infra/compose/server/discord-status/Dockerfile .
FROM debian:13-slim AS build
RUN apt-get update && apt-get install -y --no-install-recommends gcc libc6-dev libatomic1 libasound2t64 libpulse0 libx11-6 && rm -rf /var/lib/apt/lists/*
COPY infra/compose/server/discord-status/sdk/include/cdiscord.h /sdk/include/
COPY infra/compose/server/discord-status/sdk/linux/libdiscord_partner_sdk.so /sdk/lib/
COPY infra/compose/server/discord-status/discord_status.c /src/
RUN gcc -O2 -Wall -Wextra -I/sdk/include -o /discord-status /src/discord_status.c -L/sdk/lib -ldiscord_partner_sdk -Wl,-rpath,/usr/local/lib/kimono

FROM debian:13-slim
LABEL org.opencontainers.image.source=https://github.com/kimonoapps/kimono
# The SDK links its voice chat's libraries (sound, X11) even though Kimono only sets a status.
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates libatomic1 libasound2t64 libpulse0 libx11-6 \
 && rm -rf /var/lib/apt/lists/* \
 && useradd --system --uid 10102 --home-dir /var/lib/kimono-discord --create-home discord
COPY --from=build /sdk/lib/libdiscord_partner_sdk.so /usr/local/lib/kimono/
COPY --from=build /discord-status /usr/local/bin/discord-status
USER discord
WORKDIR /var/lib/kimono-discord
EXPOSE 7480
ENTRYPOINT ["/usr/local/bin/discord-status"]
