import os
import json
import re
import boto3
from decimal import Decimal
from datetime import datetime, timezone
from uuid import UUID
from hashlib import sha256
from botocore.exceptions import ClientError

menu_table = boto3.resource('dynamodb').Table(os.environ.get('MENU_TABLE', 'SliceEightMenu'))
orders_table = boto3.resource('dynamodb').Table(os.environ.get('ORDERS_TABLE', 'SliceEightOrders'))
SIZES = {'small': -70, 'medium': 0, 'large': 90}
CRUSTS = {'classic': 0, 'thin': 0, 'cheese-stuffed': 50}
TOPPINGS = {'Pepperoni', 'Mushrooms', 'Extra cheese', 'Olives', 'Pineapple', 'Chicken', 'Bell peppers', 'Red onion'}
PICKUP = {'0': 20, '1': 30, '2': 45, '3': 60}


def response(status, data):
    return {'statusCode': status, 'headers': {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': os.environ.get('ALLOWED_ORIGIN', 'http://localhost:8000'),
        'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
        'Cache-Control': 'no-store'
    }, 'body': json.dumps(data, default=lambda x: float(x) if isinstance(x, Decimal) else str(x))}


def read_menu():
    result = menu_table.scan()
    items = result.get('Items', [])
    while result.get('LastEvaluatedKey'):
        result = menu_table.scan(ExclusiveStartKey=result['LastEvaluatedKey'])
        items.extend(result.get('Items', []))
    return items


class CheckoutConflict(Exception):
    pass


def create_order(data):
    if not isinstance(data, dict):
        raise ValueError('Expected a JSON object')
    checkout_id = data.get('checkoutId')
    if not isinstance(checkout_id, str):
        raise ValueError('checkoutId must be a UUID v4')
    try:
        parsed_id = UUID(checkout_id)
    except ValueError:
        raise ValueError('checkoutId must be a UUID v4')
    if parsed_id.version != 4 or str(parsed_id) != checkout_id:
        raise ValueError('checkoutId must be a canonical UUID v4')
    order_id = 'S8-' + parsed_id.hex
    payload = {k: data[k] for k in ('items', 'promoCode', 'pickup') if k in data}
    fingerprint = sha256(json.dumps(payload, sort_keys=True, separators=(',', ':')).encode()).hexdigest()
    def existing_order():
        existing = orders_table.get_item(Key={'orderId': order_id}, ConsistentRead=True).get('Item')
        if existing is None:
            return None
        if existing.get('requestFingerprint') != fingerprint:
            raise CheckoutConflict('checkoutId already used for a different request')
        return {k: v for k, v in existing.items() if k != 'requestFingerprint'}
    existing = existing_order()
    if existing is not None:
        return existing, True
    lines = data.get('items')
    if not isinstance(lines, list) or not 1 <= len(lines) <= 20:
        raise ValueError('Provide 1 to 20 cart lines')
    promo = data.get('promoCode', '')
    pickup = data.get('pickup', '0')
    if not isinstance(promo, str) or promo not in ('', 'SLICE8', 'XMAS'):
        raise ValueError('Invalid promo code')
    if not isinstance(pickup, str) or pickup not in PICKUP:
        raise ValueError('Invalid pickup option')
    catalog = {p['pizzaId']: p for p in read_menu()}
    items = []
    for line in lines:
        if not isinstance(line, dict):
            raise ValueError('Invalid cart line')
        pid, size, crust = (line.get(k) for k in ('id', 'size', 'crust'))
        qty, extras = line.get('qty'), line.get('extras', [])
        if not all(isinstance(v, str) for v in (pid, size, crust)) or size not in SIZES or crust not in CRUSTS:
            raise ValueError('Invalid pizza selection')
        if type(qty) is not int or not 1 <= qty <= 20:
            raise ValueError('Invalid quantity')
        if not isinstance(extras, list) or len(extras) > 8 or any(not isinstance(x, str) or x not in TOPPINGS for x in extras) or len(set(extras)) != len(extras) or (pid != 'custom' and extras):
            raise ValueError('Invalid toppings')
        if pid == 'custom':
            name, base = 'Build your own', 260
        else:
            product = catalog.get(pid)
            if not product or product.get('available') is not True:
                raise ValueError('Pizza unavailable')
            name, base = product['name'], int(product['price'])
        price = base + SIZES[size] + CRUSTS[crust] + 25 * len(extras)
        items.append({'id': pid, 'name': name, 'size': size, 'crust': crust, 'qty': qty, 'extras': sorted(extras), 'price': price})
    if sum(x['qty'] for x in items) > 40:
        raise ValueError('Maximum 40 pizzas per order')
    subtotal = sum(x['price'] * x['qty'] for x in items)
    amount = (subtotal * 8 + 50) // 100 if promo == 'SLICE8' else (30 if promo == 'XMAS' and subtotal >= 300 else 0)
    discount = {'code': promo, 'amount': amount, 'label': '8% off' if promo == 'SLICE8' else 'NT$30 off'} if amount else None
    order = {'orderId': order_id, 'createdAt': datetime.now(timezone.utc).isoformat(), 'items': items, 'subtotal': subtotal, 'discount': discount, 'total': subtotal - amount, 'currency': 'TWD', 'method': 'pickup', 'pickup': str(PICKUP[pickup]) + ' minutes (demo)', 'status': 'RECEIVED', 'mode': 'cloud-demo', 'isTest': True, 'payment': 'not collected'}
    try:
        orders_table.put_item(Item={**order, 'requestFingerprint': fingerprint}, ConditionExpression='attribute_not_exists(orderId)')
    except ClientError as error:
        if error.response['Error']['Code'] != 'ConditionalCheckFailedException':
            raise
        existing = existing_order()
        if existing is None:
            raise
        return existing, True
    return order, False


def lambda_handler(event, context):
    path = event.get('path', '/health')
    method = event.get('httpMethod', 'GET')
    rid = context.aws_request_id
    print(json.dumps({'service': 'SliceEightBackend', 'path': path, 'requestId': rid}))
    try:
        if method == 'OPTIONS':
            return response(200, {})
        if path in ('/', '/health') and method == 'GET':
            return response(200, {'message': 'Welcome to Slice Eight!', 'service': 'Pizza Ordering API', 'status': 'Online', 'timestamp': datetime.now(timezone.utc).isoformat(), 'requestId': rid})
        if path == '/menu' and method == 'GET':
            items = read_menu()
            return response(200, {'source': 'Amazon DynamoDB', 'count': len(items), 'pizzas': items, 'requestId': rid})
        if method == 'GET' and path.startswith('/orders/'):
            order_id = path[len('/orders/'):]
            if not re.fullmatch(r'S8-[0-9a-f]{32}', order_id):
                return response(404, {'message': 'Order not found', 'requestId': rid})
            # Only expose minimal tracking data for high-entropy order identifiers.
            order = orders_table.get_item(Key={'orderId': order_id}, ConsistentRead=True).get('Item')
            if not order or order.get('mode') != 'cloud-demo':
                return response(404, {'message': 'Order not found', 'requestId': rid})
            status = order.get('status')
            if status not in ('RECEIVED', 'BAKING', 'QUALITY_CHECK', 'READY'):
                return response(500, {'message': 'Order status unavailable', 'requestId': rid})
            return response(200, {'source': 'Amazon DynamoDB', 'orderId': order_id, 'status': status, 'requestId': rid})
        if path == '/orders' and method == 'POST':
            body = event.get('body')
            if not isinstance(body, str) or len(body) > 16000 or event.get('isBase64Encoded'):
                raise ValueError('Invalid JSON body')
            order, replayed = create_order(json.loads(body))
            print(json.dumps({'action': 'replay_order' if replayed else 'create_order', 'orderId': order['orderId'], 'status': 'SUCCESS', 'requestId': rid}))
            return response(200 if replayed else 201, {'message': 'Existing order returned' if replayed else 'Order successfully saved', 'source': 'Amazon DynamoDB', 'order': order, 'replayed': replayed, 'requestId': rid})
        return response(404, {'message': 'Endpoint not found', 'requestId': rid})
    except CheckoutConflict as error:
        return response(409, {'message': str(error), 'requestId': rid})
    except ValueError as error:
        return response(400, {'message': str(error), 'requestId': rid})
    except Exception as error:
        print(json.dumps({'action': 'backend_error', 'errorType': type(error).__name__, 'requestId': rid}))
        return response(500, {'message': 'Backend operation failed', 'requestId': rid})
