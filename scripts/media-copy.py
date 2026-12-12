# /// script
# dependencies = ["boto3[crt]==1.44.23"]
# ///
"""Compare current S3 media in memory. --seed only creates missing destination keys."""
import argparse
import base64
import hashlib
from urllib.parse import urlencode

import boto3
from botocore.config import Config

ACCOUNT = "704834316561"
SOURCE = "amplify-d6rxi2tgca4uk-mai-theatermediabucketf0b1a2-inee7kghiv96"
TARGET = "communitytheaterdata-theatermediaf39d52a7-ncriiltnftaw"
HEADERS = ("ContentType", "ContentDisposition", "ContentEncoding", "ContentLanguage",
           "CacheControl", "Expires", "Metadata")


def require(condition, message):
    if not condition:
        raise SystemExit(message)


def inventory(s3, bucket):
    pages = s3.get_paginator("list_objects_v2").paginate(Bucket=bucket, ExpectedBucketOwner=ACCOUNT)
    return {o["Key"]: (o["ETag"], o["Size"], o["LastModified"])
            for page in pages for o in page.get("Contents", [])}


def read(s3, bucket, key, etag):
    params = dict(Bucket=bucket, Key=key, ExpectedBucketOwner=ACCOUNT)
    result = s3.get_object(**params, IfMatch=etag)
    with result["Body"] as stream:
        data = stream.read()
    tags = s3.get_object_tagging(**params)["TagSet"]
    metadata = {k: result[k] for k in HEADERS if k in result}
    if bucket == TARGET:
        require(result.get("VersionId") not in (None, "null"), "Missing destination version")
    return data, metadata, {t["Key"]: t["Value"] for t in tags}


def compare(s3, source, target, seed=False):
    require(source and target.keys() <= source.keys(), "Empty source or destination-only files. Review.")
    require(all(size <= 64 * 1024 * 1024 for _, size, _ in source.values()),
            "Review large objects before using the in-memory copier.")
    for key in target:
        require(read(s3, SOURCE, key, source[key][0]) == read(s3, TARGET, key, target[key][0]),
                "Media content, metadata or tags differ. Stop and reconcile.")
    missing = source.keys() - target.keys()
    require(seed or not missing, f"{len(missing)} missing. Comparison only.")
    for key in sorted(missing):
        data, metadata, tags = read(s3, SOURCE, key, source[key][0])
        digest = base64.b64encode(hashlib.sha256(data).digest()).decode()
        options = {"Tagging": urlencode(tags)} if tags else {}
        result = s3.put_object(Bucket=TARGET, Key=key, ExpectedBucketOwner=ACCOUNT,
                               IfNoneMatch="*", ChecksumSHA256=digest, Body=data, **metadata, **options)
        require(result.get("ChecksumSHA256") == digest, "S3 checksum mismatch")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--seed", action="store_true")
    args = parser.parse_args()
    session = boto3.Session(profile_name="community-theater", region_name="us-east-2")
    cf = session.client("cloudformation")
    stack = cf.describe_stacks(StackName="CommunityTheaterData")["Stacks"][0]
    outputs = {o["OutputKey"]: o["OutputValue"] for o in stack["Outputs"]}
    require(stack["StackId"].split(":")[4] == ACCOUNT and stack["EnableTerminationProtection"]
            and stack["StackStatus"] in ("CREATE_COMPLETE", "UPDATE_COMPLETE")
            and outputs.get("MediaBucket") == TARGET and SOURCE != TARGET, "Check CDK destination")
    s3 = session.client("s3", config=Config(retries={"mode": "standard", "total_max_attempts": 8}))
    params = dict(Bucket=TARGET, ExpectedBucketOwner=ACCOUNT)
    require(s3.get_bucket_versioning(**params).get("Status") == "Enabled", "Versioning is off")
    block = s3.get_public_access_block(**params)["PublicAccessBlockConfiguration"]
    require(len(block) == 4 and all(block.values()), "Public access block incomplete")
    source = inventory(s3, SOURCE)
    target = inventory(s3, TARGET)
    print(f"Current objects: {len(source)} source, {len(target)} destination", flush=True)
    if args.seed:
        versions = s3.get_paginator("list_object_versions").paginate(**params)
        for page in versions:
            require(not any(o["IsLatest"] for o in page.get("DeleteMarkers", [])),
                    "Destination contains deleted objects. Review before seeding.")
        compare(s3, source, target, seed=True)
        target = inventory(s3, TARGET)
    compare(s3, source, target)
    require(source == inventory(s3, SOURCE) and target == inventory(s3, TARGET), "Media changed. Repeat check.")
    print(f"Verified {len(source)} current files, {sum(v[1] for v in source.values())} bytes, metadata and tags.")


if __name__ == "__main__":
    main()
