# keys/

Deployment keys live here. **Nothing private is committed** — see `.gitignore`.

| File | Committed? | Purpose |
|---|---|---|
| `oracle_free_id_ed25519.pub` | YES (public) | SSH public key injected into the Oracle A1.Flex VM at Stage A launch |
| `oracle_free_id_ed25519` | **NO — local only** | SSH private key for the same VM (`chmod 600`; keep out of any git remote) |
| `admin_key.pem` | **NO — local only** | OCI API signing key (rulings OR12/OR15) — **generated passphrase-free in the operator sandbox 2026-12-09** (PKCS#8, `chmod 600`); the private half never leaves the machine or the chat. Its public half is uploaded to OCI Console → API Keys with the **new** fingerprint; the old `b1:44:df:25:…` fingerprint belongs to the lost/deleted key and is dead |
| `admin_key.pub` | YES (public) | Public half of `admin_key.pem` — upload this exact file to **OCI Console → Identity → Users → API Keys → Add API Key**. Registration fingerprint (MD5 of DER): `be:75:09:9f:73:5e:82:14:48:fb:a2:09:5a:6d:43:c4` — set `OCI_CLI_FINGERPRINT` to this value for Stage A |

Generate your own pair if you prefer:

```bash
ssh-keygen -t ed25519 -f ~/.ssh/oracle_free_id_ed25519 -C "oracle-free-oc-proxy"
SSH_PUBKEY_FILE=~/.ssh/oracle_free_id_ed25519.pub bash oc-proxy/deploy-oc-proxy-oci-stage-a.sh
```
