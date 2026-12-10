# keys/

Deployment keys live here. **Nothing private is committed** — see `.gitignore`.

| File | Committed? | Purpose |
|---|---|---|
| `oracle_free_id_ed25519.pub` | YES (public) | SSH public key injected into the Oracle A1.Flex VM at Stage A launch |
| `oracle_free_id_ed25519` | **NO — local only** | SSH private key for the same VM (`chmod 600`; keep out of any git remote) |
| `admin_key.pem` | **NO — local only** | OCI API signing key (rulings OR12/OR15) — **generated passphrase-free in the operator sandbox 2026-12-10** (RSA-2048 PKCS#8, `chmod 600`) after the 2026-12-09 recycle wipe (OR17) destroyed its predecessor; the private half never leaves the machine or the chat. Dead predecessor fingerprints: `b1:44:df:25:…` (pre-OR15) and `be:75:09:9f:…:43:c4` (wiped 2026-12-09) |
| `admin_key.pub` | YES (public) | Public half of `admin_key.pem` — upload this exact file to **OCI Console → Identity → Users → API Keys → Add API Key** (and delete the two dead fingerprints above). Registration fingerprint (MD5 of DER): `4e:bc:e2:b1:17:9f:8b:5f:86:59:7e:25:06:fa:f3:fe` — set `OCI_CLI_FINGERPRINT` to this value for Stage A |

Generate your own pair if you prefer:

```bash
ssh-keygen -t ed25519 -f ~/.ssh/oracle_free_id_ed25519 -C "oracle-free-oc-proxy"
SSH_PUBKEY_FILE=~/.ssh/oracle_free_id_ed25519.pub bash oc-proxy/deploy-oc-proxy-oci-stage-a.sh
```
