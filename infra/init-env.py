"""Create a private deployment environment. Run in the release directory on Linux."""
import argparse
import base64
import os
import secrets

parser = argparse.ArgumentParser()
parser.add_argument("hostname")
args = parser.parse_args()
if not all(c.isalnum() or c in ".-" for c in args.hostname):
    parser.error("Supply just the existing public hostname")
values = {k: secrets.token_hex(32) for k in (
    "PCB_DB_PASSWORD", "PCB_JWT_SECRET", "PCB_QR_SECRET", "PCB_CNIC_HASH_KEY",
    "PCB_WEBHOOK_SECRET", "PROJECTION_TOKEN", "PCB_SEED_PASSWORD")}
values["PCB_CNIC_KEY"] = base64.urlsafe_b64encode(secrets.token_bytes(32)).decode()
values["PCB_DOMAIN"] = args.hostname
with os.fdopen(os.open(".env", os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "w") as output:
    for key, value in values.items():
        output.write(f"{key}={value}\n")
