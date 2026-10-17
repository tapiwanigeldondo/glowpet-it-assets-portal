import re

with open('/tmp/logo_base64.txt', 'r') as f:
    b64 = f.read().strip()

with open('/src/lib/utils.ts', 'r') as f:
    content = f.read()

# Locate the getCompanyLogoDataUrl function block and replace it
pattern = r'export function getCompanyLogoDataUrl\(\): string \{[\s\S]*?\}'
replacement = f"export function getCompanyLogoDataUrl(): string {{\n  return 'data:image/jpeg;base64,{b64}';\n}}"

new_content = re.sub(pattern, replacement, content)

with open('/src/lib/utils.ts', 'w') as f:
    f.write(new_content)

print("Logo function successfully updated!")
