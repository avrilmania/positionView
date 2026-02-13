import sys
sys.stdout.reconfigure(encoding='utf-8')

with open('server.log', 'r', encoding='utf-8', errors='ignore') as f:
    lines = f.readlines()
    print('Last 20 lines:')
    for line in lines[-20:]:
        print(line, end='')
