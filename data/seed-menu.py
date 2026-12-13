# Run from repository root with AWS credentials configured locally.
import json, boto3
from pathlib import Path
client = boto3.client('dynamodb')
for item in json.loads(Path('data/sample-menu.json').read_text()):
    client.put_item(TableName='SliceEightMenu', Item=item, ConditionExpression='attribute_not_exists(pizzaId)')
