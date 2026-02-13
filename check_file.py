with open('price_service.py', 'r', encoding='utf-8') as f:
    lines = f.readlines()
    print(f'Total lines: {len(lines)}')
    print('Lines 40-70:')
    for i in range(39, min(70, len(lines))):
        print(f'{i+1}: {lines[i]}', end='')
