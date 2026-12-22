# Portable MCP key recovery

Use the owner's existing private cloud drive, with encryption completed locally
before uploading. No new subscription, public link, plaintext key file, account
password, CRM export or full database dump is required. Keep the recovery
passphrase on paper separately from the computer and cloud account. Cloud account
recovery must itself remain available after losing the computer. These are
distinct conditions; merely creating a local archive closes neither one.

The operator tool uses the official age 1.4.0 executable and its bundled batchpass
plugin. It does not implement a new encryption scheme. Password input is hidden;
the passphrase is passed only through an ephemeral child environment, never a
command argument, file, Git, chat or raw log. Both source keys and recovered bytes
stay in memory. The child receives no application or cloud credentials.

- [Official release](https://github.com/FiloSottile/age/releases/tag/v1.4.0)
- [Official usage](https://github.com/FiloSottile/age)
- Windows archive SHA256: `127128b0b996b289f83515cf623665c720260cbfbb3546fbf5954e5f50b7b45f`.
  The operator also pins both executable hashes; substituted tools are refused.

## Procedure

1. Verify the destination account and a new private folder, with only the owner
   listed and general access restricted. Do not silently use a connector logged
   into a different account. Record location privately, outside the public issue.
2. Export with `scripts/security/mcp-portable-recovery.ps1 -Mode Export`, specifying
   an unused `.age` filename directly inside the protected vault. The owner enters
   and confirms a new strong recovery passphrase; at least eight independent
   random words are recommended. The length check alone does not prove entropy.
3. The archive contains the existing MCP keys plus any explicitly named protected
   pending service identity, pilot approval and deployment manifest records that
   exist. Missing records are not invented. It excludes owner DB passwords,
   Stripe credentials, CRM data and dumps. Refresh the archive after installing
   independent disclosure pins/manifest; never overwrite the prior generation.
4. Upload only the encrypted `.age` file to that private folder. Read permissions
   back, download the stored bytes, compare the ciphertext checksum and run
   `-Mode Verify` on the downloaded file with the owner's hidden passphrase.
   Require an exact comparison with the protected source. The tool writes only
   sanitized receipts into the local protected vault.
5. Rehearse `-Mode Restore` into a fresh vault. This mode does not read the original
   DPAPI source: it decrypts the portable archive and seals the records for the
   current Windows user, including a protected backup of the MCP keys. It neither
   installs credentials in cloud services nor enables MCP. Only an absent target
   named `restore-<32 lowercase hexadecimal characters>` directly under the
   existing local LegalHubMcp directory is accepted; no existing vault is replaced.
6. Confirm the paper passphrase custody and independent access/recovery of the
   chosen cloud account. Keep the archive, tool version/hash, private expected pin
   record and recovery instructions available to the approved custodian. Do not
   put the passphrase in the same cloud folder or public GitHub evidence.

On a replacement Windows computer, obtain the pinned official tools and this
operator script through a trusted channel, recover the encrypted archive, then
use Restore with a fresh target and the paper passphrase. Reconcile recovered
identities and pins before any server installation. A local process rehearsal
demonstrates the portable format and re-sealing, not an actual second-host drill.
Failure can leave an encrypted partial restore vault; use a new absent target
after inspecting the receipt rather than overwriting or activating it.

## Evidence boundary

Hidden input retains the minimum of 32 characters. Short input or mismatched
confirmation produces fixed Russian guidance and can be retried up to three
times; exhaustion refuses the operation without creating an archive. No entered
text or actual length is logged.

The isolated Windows test executes ten checks: short-input refusal, mismatch
refusal, successful corrected input, Export, separate-process Verify, rejection of
a wrong passphrase, archive overwrite refusal, source-free fresh Restore, restore
overwrite refusal, and stale-source refusal. All fixtures are artificial. The
workflow has read-only repository permission and no cloud secrets. It cannot
prove the owner's real destination, paper custody, cloud-account recovery,
current completeness of release pins or deployed MCP state. Public reports must
retain these distinctions and omit account, folder, archive and key identifiers.
