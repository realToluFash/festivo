"""Keeps the store's objects across a restart or recreation of its container.

LocalStack's community edition holds objects in memory (persistence is a paid
feature), so a recreated container comes back with empty buckets while Postgres
still holds the rows that point into them. This mirrors each bucket to a volume
(PERSIST_DIR) and back, with each object's content type and metadata.

  restore   copy the volume into the buckets; runs once, after they are configured
  save      mirror the buckets onto the volume once; with --strict, exit 1 if any bucket or object could not be saved
  loop      save every PERSIST_INTERVAL seconds; a graceful stop saves once more first (entrypoint.sh), so only a kill loses the last few seconds

Only the current version of an object is kept. A bucket that cannot be listed is
left as the volume has it, so a failure never empties the copy.
"""
import json
import os
import sys
import time

import boto3
from botocore.config import Config

ROOT = os.environ.get("PERSIST_DIR", "/persist")
BUCKETS = [b for b in os.environ.get("PERSIST_BUCKETS", "").split() if b]
s3 = boto3.client(
    "s3",
    endpoint_url="http://localhost:4566",
    region_name=os.environ.get("AWS_DEFAULT_REGION", "us-east-1"),
    aws_access_key_id=os.environ.get("AWS_ACCESS_KEY_ID", "test"),
    aws_secret_access_key=os.environ.get("AWS_SECRET_ACCESS_KEY", "test"),
    config=Config(retries={"max_attempts": 3}),
)


def paths(bucket, key):
    base = os.path.join(ROOT, bucket)
    return os.path.join(base, "data", key), os.path.join(base, "meta", key + ".json")


def listing(bucket):
    found = {}
    for page in s3.get_paginator("list_objects_v2").paginate(Bucket=bucket):
        for item in page.get("Contents", []):
            found[item["Key"]] = item["ETag"]
    return found


def kept(bucket):
    out = {}
    meta_root = os.path.join(ROOT, bucket, "meta")
    for dirpath, _, files in os.walk(meta_root):
        for name in files:
            if name.endswith(".json"):
                rel = os.path.relpath(os.path.join(dirpath, name), meta_root)
                out[rel[: -len(".json")]] = os.path.join(dirpath, name)
    return out


def write(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = path + ".tmp"
    with open(tmp, "wb") as handle:
        handle.write(data)
        handle.flush()
        os.fsync(handle.fileno())
    os.replace(tmp, path)


def save():
    """Returns whether every bucket and object was saved."""
    complete = True
    os.makedirs(ROOT, exist_ok=True)
    for bucket in BUCKETS:
        try:
            current = listing(bucket)
        except Exception as error:
            print(f"persist: not saving {bucket}: {error}", flush=True)
            complete = False
            continue
        on_disk = kept(bucket)
        for key, etag in current.items():
            data_path, meta_path = paths(bucket, key)
            if key in on_disk:
                with open(meta_path) as handle:
                    if json.load(handle).get("ETag") == etag:
                        continue
            try:
                head = s3.head_object(Bucket=bucket, Key=key)
                body = s3.get_object(Bucket=bucket, Key=key)["Body"].read()
                meta = {
                    "ETag": etag,
                    "ContentType": head.get("ContentType"),
                    "CacheControl": head.get("CacheControl"),
                    "ContentDisposition": head.get("ContentDisposition"),
                    "ContentEncoding": head.get("ContentEncoding"),
                    "Metadata": head.get("Metadata", {}),
                }
                write(data_path, body)
                write(meta_path, json.dumps({k: v for k, v in meta.items() if v}).encode())
            except Exception as error:
                print(f"persist: skipped {bucket}/{key}: {error}", flush=True)
                complete = False
        for key in set(on_disk) - set(current):
            data_path, meta_path = paths(bucket, key)
            for path in (meta_path, data_path):
                if os.path.exists(path):
                    os.remove(path)
    return complete


def restore():
    for bucket in BUCKETS:
        count = 0
        for key, meta_path in kept(bucket).items():
            data_path, _ = paths(bucket, key)
            if not os.path.exists(data_path):
                continue
            with open(meta_path) as handle:
                meta = json.load(handle)
            args = {k: v for k, v in meta.items() if k != "ETag"}
            with open(data_path, "rb") as handle:
                s3.put_object(Bucket=bucket, Key=key, Body=handle, **args)
            count += 1
        print(f"persist: restored {count} objects into {bucket}", flush=True)


if __name__ == "__main__":
    mode = sys.argv[1] if len(sys.argv) > 1 else ""
    if mode == "restore":
        restore()
    elif mode == "save":
        if not save() and "--strict" in sys.argv[2:]:
            sys.exit(1)
    elif mode == "loop":
        interval = int(os.environ.get("PERSIST_INTERVAL", "5"))
        while True:
            time.sleep(interval)
            try:
                save()
            except Exception as error:
                print(f"persist: save failed: {error}", flush=True)
    else:
        sys.exit("usage: persist.py restore|save|loop")
