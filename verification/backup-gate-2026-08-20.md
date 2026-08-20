# Backup and isolation gate — 2026-08-20

- Frozen source checkout: `/Users/wavy/Documents/Internshit/Mindcraft/mindcraft-develop`
- Isolated native checkout: `/Users/wavy/Documents/Internshit/Mindcraft/mindcraft-native-andy`
- Native branch: `native-fabric-body`
- Private snapshot: `Wavy77/Minecraft-AI-Agent-Lab-pre-native-2026-08-20`
- Snapshot commit: `6261b881916058586054a2c38b42032728271b71`
- Snapshot tree: `9816fc9d20c250afcef49fb4a4a085b79258a689`
- Original public repository: `Wavy77/Minecraft-AI-Agent-Lab`
- Original public `main`: `6f2939eb12c62296a73136248a5eabc5b027674a`

Verified before development:

- GitHub visibility was `PRIVATE`.
- `git ls-remote` returned the snapshot commit.
- A fresh authenticated clone returned the same commit and tree.
- The secret scan found no credible credential; placeholder password comments were reviewed as non-secrets.
- Ignored runtime data, logs, dependencies, caches, saves, launcher state, environment files, and generated artifacts were not uploaded.
- The public remote SHA was unchanged.

The frozen working tree contained pre-existing dirty state. Four generated memory export files changed independently after the snapshot and before process inspection; native implementation never writes to that checkout. The immutable snapshot commit is therefore the byte-stable preservation baseline.
