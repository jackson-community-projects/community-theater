# /// script
# dependencies = ["boto3[crt]==1.44.23"]
# ///
"""Compare catalogs, or seed missing rows in the standalone stack. Never update/delete."""
import argparse

import boto3
from botocore.config import Config

SOURCE = "2bua5yjw5fdc3f5lzrfldgmziq"
MODELS = ("Theater", "Screen", "Movie", "Booking", "Event", "VenueItem", "VenueItemAvailability")
STACK = "CommunityTheaterData"


def require(condition, message):
    if not condition:
        raise SystemExit(message)


def pages(client, operation, key, **kwargs):
    for page in client.get_paginator(operation).paginate(**kwargs):
        yield from page.get(key, [])


def inventory(appsync, db, api_id):
    resources = {
        source["name"]: source["dynamodbConfig"]["tableName"]
        for source in pages(appsync, "list_data_sources", "dataSources", apiId=api_id)
        if source["type"] == "AMAZON_DYNAMODB"
    }
    tables = {name: f"{name}-{api_id}-NONE" for name in MODELS}
    require(resources == {f"{name}Table": table for name, table in tables.items()},
            "Unexpected AppSync data sources")
    for table in tables.values():
        state = db.describe_table(TableName=table)["Table"]
        require(state["TableStatus"] == "ACTIVE" and state["KeySchema"] ==
                [{"AttributeName": "id", "KeyType": "HASH"}], f"Check table {table}")
        if api_id != SOURCE:
            require(state.get("DeletionProtectionEnabled"), f"Deletion protection off for {table}")
        backup = db.describe_continuous_backups(TableName=table)["ContinuousBackupsDescription"]
        status = backup["PointInTimeRecoveryDescription"]["PointInTimeRecoveryStatus"]
        require(status == "ENABLED", f"{table} recovery status {status}")
    return tables


def snapshot(db, tables):
    return {
        model: {item["id"]["S"]: item for item in pages(
            db, "scan", "Items", TableName=table, ConsistentRead=True
        )} for model, table in tables.items()
    }


def missing(source, target):
    for model in MODELS:
        for key, record in target[model].items():
            require(source[model].get(key) == record,
                    f"{model} has divergent rows. Stop and reconcile before continuing.")
    return [(model, record) for model in MODELS for key, record in source[model].items()
            if key not in target[model]]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--seed", action="store_true", help="Insert missing rows on the new side only")
    args = parser.parse_args()
    session = boto3.Session(profile_name="community-theater", region_name="us-east-2")
    config = Config(retries={"mode": "standard", "total_max_attempts": 8})
    cf = session.client("cloudformation", config=config)
    appsync = session.client("appsync", config=config)
    db = session.client("dynamodb", config=config)
    stack = cf.describe_stacks(StackName=STACK)["Stacks"][0]
    require(stack["StackId"].startswith("arn:aws:cloudformation:us-east-2:704834316561:stack/CommunityTheaterData/")
            and stack["StackStatus"] in ("CREATE_COMPLETE", "UPDATE_COMPLETE")
            and stack["EnableTerminationProtection"], "Check destination stack and protection")
    target_id = next(o["OutputValue"] for o in stack["Outputs"] if o["OutputKey"] == "CatalogId")
    require(target_id and target_id != SOURCE, "Source and destination must be distinct")
    original = inventory(appsync, db, SOURCE)
    destination = inventory(appsync, db, target_id)
    source = snapshot(db, original)
    target = snapshot(db, destination)
    inserts = missing(source, target)
    for name in MODELS:
        print(f"{name}: {len(source[name])} live, {len(target[name])} separate")
    require(not inserts or args.seed, f"{len(inserts)} rows missing. Comparison only.")
    for start in range(0, len(inserts), 10):
        db.transact_write_items(TransactItems=[{"Put": {
            "TableName": destination[model], "Item": record,
            "ConditionExpression": "attribute_not_exists(id)",
        }} for model, record in inserts[start:start+10]])
    require(snapshot(db, destination) == source, "Destination verification failed")
    require(snapshot(db, original) == source, "Source changed during copy. Reconcile before switching.")
    print(f"Verified {sum(map(len, source.values()))} rows, all attributes, across {len(MODELS)} models.")


if __name__ == "__main__":
    main()
