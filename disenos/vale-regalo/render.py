# Genera el JPG del vale para imprimir (4000x1800).
# Uso: python3 disenos/vale-regalo/render.py CAN-XXXX [monto] [vence dd/mm/aaaa]
import sys, os
from playwright.sync_api import sync_playwright
cod = sys.argv[1].upper(); monto = sys.argv[2] if len(sys.argv) > 2 else '25000'; vence = sys.argv[3] if len(sys.argv) > 3 else ''
aqui = os.path.dirname(os.path.abspath(__file__))
salida = os.path.join(os.getcwd(), f'Vale_Canelo_{int(monto)//1000}mil_{cod}.jpg')
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 2000, 'height': 900}, device_scale_factor=2)
    pg.goto(f'file://{aqui}/vale.html#cod={cod}&monto={monto}' + (f'&vence={vence}' if vence else '')); pg.wait_for_timeout(900)
    pg.screenshot(path=salida, type='jpeg', quality=95); b.close()
print(salida)
