#!/usr/bin/env python3
"""Private CloudShell order manager; uses existing AWS CLI authentication."""
import argparse, datetime as dt, json, os, select, subprocess, sys
STAGES = ['RECEIVED','BAKING','QUALITY_CHECK','READY']
TABLE='SliceEightOrders'
def aws(*args):
    p=subprocess.run(['aws', 'dynamodb', *args,'--region','us-east-1','--output','json','--no-cli-pager'],capture_output=True,text=True,timeout=60)
    if p.returncode: raise RuntimeError(p.stderr.strip())
    return json.loads(p.stdout or '{}')
def val(v):
    if 'S' in v: return v['S']
    if 'N' in v: return v['N']
    if 'L' in v: return [val(x) for x in v['L']]
    if 'M' in v: return {k:val(x) for k,x in v['M'].items()}
    return v.get('BOOL')
def timestamp(o):
    try:
        t=dt.datetime.fromisoformat(o.get('createdAt','').replace('Z','+00:00'))
        return t.timestamp() if t.tzinfo else float('-inf')
    except (ValueError,TypeError,AttributeError): return float('-inf')
def clean(x): return ''.join(c if c.isprintable() else '?' for c in str(x))
def order_rows(items):
    return sorted([{k:val(v) for k,v in i.items()} for i in items],key=lambda o:(timestamp(o),o.get('orderId','')),reverse=True)
def fetch():
    return order_rows(aws('scan','--table-name',TABLE,'--consistent-read','--projection-expression','orderId, createdAt, #s, #t, #i','--expression-attribute-names',json.dumps({'#s':'status','#t':'total','#i':'items'})).get('Items',[]))
def localtime(o):
    t=timestamp(o)
    return dt.datetime.fromtimestamp(t,dt.timezone(dt.timedelta(hours=8))).strftime('%m-%d %H:%M:%S') if t!=float('-inf') else 'Unknown'
def advance(o):
    old=o.get('status'); new=STAGES[STAGES.index(old)+1]
    aws('update-item','--table-name',TABLE,'--key',json.dumps({'orderId':{'S':o['orderId']}}),'--update-expression','SET #s = :new','--condition-expression','attribute_exists(orderId) AND #s = :old','--expression-attribute-names',json.dumps({'#s':'status'}),'--expression-attribute-values',json.dumps({':old':{'S':old},':new':{'S':new}}))
    return new
def main():
    parser=argparse.ArgumentParser(); parser.add_argument('--refresh',type=int,default=10); parser.add_argument('--once',action='store_true'); args=parser.parse_args(); interval=max(10,args.refresh)
    query=''; status='ALL'; note=''; seen=None
    while True:
        try: orders=fetch()
        except Exception as e: print('AWS read failed:',clean(e)); return 1
        ids={o.get('orderId') for o in orders}; new_ids=ids-seen if seen is not None else set(); seen=ids
        if not args.once: print('\033[2J\033[H',end='')
        print('SLICE EIGHT | PRIVATE KITCHEN CONTROL CENTER | Taiwan time (UTC+8)')
        print(f'Total {len(orders)} | '+ ' | '.join(f'{s}: {sum(o.get("status")==s for o in orders)}' for s in STAGES))
        if new_ids: print('\aNEW ORDERS:',len(new_ids))
        rows=[o for o in orders if query.lower() in o.get('orderId','').lower() and (status=='ALL' or o.get('status')==status)]
        print(f'Newest first | Filter: {status} | Search: {clean(query) or "all"}')
        print(f'{"#":>3}  {"CREATED":16} {"ORDER ID":36} {"STATUS":15} TOTAL (NT$)')
        for i,o in enumerate(rows,1): print(f'{i:3}  {localtime(o):16} {clean(o.get("orderId","")):36} {clean(o.get("status","UNKNOWN")):15} {clean(o.get("total","?"))}')
        if note: print(note); note=''
        if args.once: return 0
        print(f'Enter order number for details/update | f filter | s search | r refresh | q quit\nRefresh every {interval}s while idle. > ',end='',flush=True)
        if not select.select([sys.stdin],[],[],interval)[0]: continue
        cmd=sys.stdin.readline().strip().lower()
        if cmd=='q' or not cmd and not sys.stdin.isatty(): return 0
        if cmd=='f':
            print('0 ALL; 1 RECEIVED; 2 BAKING; 3 QUALITY_CHECK; 4 READY'); v=input('Filter: ').strip();
            if v in ['0','1','2','3','4']: status=(['ALL']+STAGES)[int(v)]
        elif cmd=='s': query=input('Order ID search (blank clears): ').strip()
        elif cmd.isdigit() and 1<=int(cmd)<=len(rows):
            o=rows[int(cmd)-1]; print('\n',clean(o.get('orderId')),clean(o.get('status')), 'NT$',clean(o.get('total')))
            for item in o.get('items',[]):
                print(' ',clean(item.get('qty','?')),'x',clean(item.get('name','?')),clean(item.get('size','')),clean(item.get('crust','')), ' | extras:',clean(', '.join(map(str,item.get('extras',[])))))
            old=o.get('status')
            if old in STAGES[:-1]:
                nxt=STAGES[STAGES.index(old)+1]
                if input(f'Advance to {nxt}? [y/N] ').strip().lower()=='y':
                    try: note='Updated '+clean(o['orderId'])+' to '+advance(o)
                    except Exception as e: note='Update failed (refresh and check permissions/status): '+clean(e)
            else: input('No next valid stage. Press Enter to return.')
if __name__=='__main__':
    try: sys.exit(main())
    except (KeyboardInterrupt,EOFError): print('\nClosed.')
