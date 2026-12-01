# keys/

Deployment keys live here. **Nothing private is committed** — see `.gitignore`.

| File | Committed? | Purpose |
|---|---|---|
| `oracle_free_id_ed25519.pub` | YES (public) | SSH public key injected into the Oracle A1.Flex VM at Stage A launch |
| `oracle_free_id_ed25519` | **NO — local only** | SSH private key for the same VM (`chmod 600`; keep out of any git remote) |
| `admin_key.pem` | **NO — local only** | OCI API signing key (ruling OR12) — downloaded from OCI Console → API Keys; paired with the fingerprint in your env |

Generate your own pair if you prefer:

```bash
ssh-keygen -t ed25519 -f ~/.ssh/oracle_free_id_ed25519 -C "oracle-free-oc-proxy"
SSH_PUBKEY_FILE=~/.ssh/oracle_free_id_ed25519.pub bash oc-proxy/deploy-oc-proxy-oci-stage-a.sh
```
