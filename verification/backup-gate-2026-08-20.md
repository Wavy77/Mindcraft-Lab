# Backup and isolation gate — 2026-08-20

- Frozen source checkout: `/Users/wavy/Documents/Internshit/Mindcraft/mindcraft-develop`
- Isolated native checkout: `/Users/wavy/Documents/Internshit/Mindcraft/mindcraft-native-andy`
- Native branch: `native-fabric-body`
- Private snapshot: `Wavy77/Minecraft-AI-Agent-Lab-pre-native-2026-08-20`
- Snapshot commit: `6261b881916058586054a2c38b42032728271b71`
- Snapshot tree: `9816fc9d20c250afcef49fb4a4a085b79258a689`
- Source addendum commit: `8cefe2357844e44f3d4316fa10334ee8e50e8097`
- Source addendum tree: `f58f3b87f0c22a3d05d6760e004bb82ca1783ae2`
- Original public repository: `Wavy77/Minecraft-AI-Agent-Lab`
- Original public `main`: `6f2939eb12c62296a73136248a5eabc5b027674a`

Verified before development:

- GitHub visibility was `PRIVATE`.
- `git ls-remote` returned the snapshot commit.
- A fresh authenticated clone returned the same commit and tree.
- The secret scan found no credible credential; placeholder password comments were reviewed as non-secrets.
- Ignored runtime data, logs, dependencies, caches, saves, launcher state, environment files, and generated artifacts were not uploaded.
- The public remote SHA was unchanged.

Post-gate dependency testing exposed that the global macOS Git ignore pattern `Library` had hidden six core files under `src/agent/library/` from Git's untracked report. No source was changed: the exact frozen bytes were secret-scanned, added in a second private backup commit, pushed, and verified through a fresh clone. Their six SHA-256 hashes match the frozen checkout. The native branch merges that addendum. The original snapshot commit remains immutable.

The frozen working tree contained pre-existing dirty state. Four generated memory export files changed independently after the snapshot and before process inspection; native implementation never writes to that checkout. The immutable snapshot commit is therefore the byte-stable preservation baseline.
