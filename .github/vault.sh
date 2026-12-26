#!/bin/sh
# A made-up vault with the plugin inside, and an Obsidian profile that opens it.
set -e
node scripts/make-vault.js vault
mkdir -p vault/.obsidian/plugins/engraved-yggdrasil profile
cp main.js manifest.json styles.css vault/.obsidian/plugins/engraved-yggdrasil/
echo '["engraved-yggdrasil"]' > vault/.obsidian/community-plugins.json
echo "{\"vaults\":{\"demo\":{\"path\":\"$PWD/vault\",\"ts\":1,\"open\":true}}}" > profile/obsidian.json
