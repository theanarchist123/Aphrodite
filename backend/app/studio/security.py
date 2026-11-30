from __future__ import annotations

import base64
import hashlib
import hmac
import json
import secrets
from pathlib import Path
from typing import Any

from cryptography.fernet import Fernet
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import (
    Ed25519PrivateKey,
    Ed25519PublicKey,
)

BASE32_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def generate_token(n_bytes: int = 32) -> str:
    return secrets.token_urlsafe(n_bytes)


def generate_seal_code() -> str:
    """Short human-readable code like NW7K-4QPM-2XRA."""
    parts = []
    for _ in range(3):
        chunk = "".join(secrets.choice(BASE32_ALPHABET) for _ in range(4))
        parts.append(chunk)
    return "-".join(parts)


def _derive_fernet_key(master_secret: str, studio_dir: Path | None = None) -> bytes:
    secret = master_secret.strip()
    if not secret and studio_dir is not None:
        key_file = studio_dir / ".dev_master_key"
        if key_file.exists():
            secret = key_file.read_text(encoding="utf-8").strip()
        else:
            secret = secrets.token_urlsafe(32)
            key_file.write_text(secret, encoding="utf-8")
    if not secret:
        secret = "aphrodite-dev-ephemeral-master-key"
    digest = hashlib.sha256(secret.encode("utf-8")).digest()
    return base64.urlsafe_b64encode(digest)


def encrypt_secret(plaintext: str, master_secret: str, studio_dir: Path | None = None) -> str:
    f = Fernet(_derive_fernet_key(master_secret, studio_dir))
    return f.encrypt(plaintext.encode("utf-8")).decode("ascii")


def decrypt_secret(ciphertext: str, master_secret: str, studio_dir: Path | None = None) -> str:
    f = Fernet(_derive_fernet_key(master_secret, studio_dir))
    return f.decrypt(ciphertext.encode("ascii")).decode("utf-8")


def generate_ed25519_keypair(
    master_secret: str, studio_dir: Path | None = None
) -> tuple[str, str]:
    """Generate an Ed25519 keypair, returning (public_pem_b64, encrypted_private_pem)."""
    priv = Ed25519PrivateKey.generate()
    pub_pem = priv.public_key().public_bytes(
        encoding=serialization.Encoding.PEM,
        format=serialization.PublicFormat.SubjectPublicKeyInfo,
    ).decode("ascii")
    priv_pem = priv.private_bytes(
        encoding=serialization.Encoding.PEM,
        format=serialization.PrivateFormat.PKCS8,
        encryption_algorithm=serialization.NoEncryption(),
    ).decode("ascii")
    return pub_pem, encrypt_secret(priv_pem, master_secret, studio_dir)


def canonical_payload_bytes(payload: dict[str, Any]) -> bytes:
    return json.dumps(payload, sort_keys=True, separators=(",", ":")).encode("utf-8")


def sign_payload(
    payload: dict[str, Any],
    encrypted_privkey: str,
    master_secret: str,
    studio_dir: Path | None = None,
) -> str:
    priv_pem = decrypt_secret(encrypted_privkey, master_secret, studio_dir)
    priv = serialization.load_pem_private_key(priv_pem.encode("ascii"), password=None)
    assert isinstance(priv, Ed25519PrivateKey)
    sig = priv.sign(canonical_payload_bytes(payload))
    return base64.urlsafe_b64encode(sig).decode("ascii")


def verify_payload_signature(
    payload: dict[str, Any], signature_b64: str, pubkey_pem: str
) -> bool:
    try:
        pub = serialization.load_pem_public_key(pubkey_pem.encode("ascii"))
        if not isinstance(pub, Ed25519PublicKey):
            return False
        sig = base64.urlsafe_b64decode(signature_b64.encode("ascii"))
        pub.verify(sig, canonical_payload_bytes(payload))
        return True
    except Exception:
        return False


def constant_time_equals(a: str, b: str) -> bool:
    return hmac.compare_digest(a.encode("utf-8"), b.encode("utf-8"))
